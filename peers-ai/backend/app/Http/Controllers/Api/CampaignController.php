<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Campaign;
use App\Models\CampaignContact;
use App\Models\Contact;
use App\Support\Ws;
use Illuminate\Http\Request;

/** Dialer: outbound calling campaigns. */
class CampaignController extends Controller
{
    public const DEFAULTS = ['window' => ['start' => '10:00', 'end' => '19:00', 'days' => [1, 2, 3, 4, 5, 6]], 'concurrency' => 1, 'retries' => 1, 'retry_gap_min' => 60, 'rules' => ['tags' => []], 'skip_dnc' => true,
        'gap_sec' => 10, 'skip_statuses' => ['do_not_call', 'wrong_number']];

    public function index()
    {
        $list = Campaign::where('workspace_id', Ws::id())->with('agent:id,name', 'phoneNumber:id,number,nickname')->withCount([
            'contacts', 'contacts as done_count' => fn ($q) => $q->where('status', 'done'), 'contacts as failed_count' => fn ($q) => $q->where('status', 'failed'),
            'contacts as waiting_count' => fn ($q) => $q->whereIn('status', ['queued', 'calling']),
            'contacts as interested_count' => fn ($q) => $q->where('outcome', 'interested'),
        ])->orderByDesc('id')->get();

        return request()->input('kind') ? $list->where('kind', request()->input('kind'))->values() : $list;
    }

    protected function rules(): array
    {
        return ['name' => 'sometimes|string|max:120', 'kind' => 'sometimes|in:standard,auto,phone_link', 'agent_id' => 'nullable|integer', 'phone_number_id' => 'nullable|integer',
            'settings' => 'nullable|array', 'starts_at' => 'nullable|date', 'contact_ids' => 'nullable|array', 'contact_ids.*' => 'integer',
            'list_ids' => 'nullable|array', 'list_ids.*' => 'integer', 'numbers' => 'nullable|string|max:200000', 'description' => 'nullable|string|max:2000'];
    }

    public function store(Request $r)
    {
        $d = $r->validate($this->rules() + ['name' => 'required|string|max:120']);
        $c = Campaign::create(['workspace_id' => Ws::id(), 'name' => $d['name'], 'kind' => $d['kind'] ?? 'standard', 'agent_id' => $d['agent_id'] ?? null, 'phone_number_id' => $d['phone_number_id'] ?? null,
            'settings' => array_replace_recursive(self::DEFAULTS, $d['settings'] ?? [], array_filter(['description' => $d['description'] ?? null, 'list_ids' => $d['list_ids'] ?? null])), 'starts_at' => $d['starts_at'] ?? null, 'status' => 'draft']);
        $this->attach($c, $this->gather($d));

        return $this->show($c);
    }

    /** Everyone to call: chosen contacts, the people in chosen lists, and typed or pasted numbers (new numbers become leads). */
    protected function gather(array $d): array
    {
        $ws = Ws::id();
        $ids = $d['contact_ids'] ?? [];
        if (! empty($d['list_ids'])) {
            $lists = \App\Models\ContactList::where('workspace_id', $ws)->whereIn('id', $d['list_ids'])->pluck('id');
            $ids = array_merge($ids, \Illuminate\Support\Facades\DB::table('ai_list_contacts')->whereIn('list_id', $lists)->pluck('contact_id')->all());
        }
        foreach (\App\Services\Leads::parseLines($d['numbers'] ?? '') as $p) {
            $ids[] = \App\Services\Leads::findOrMake($ws, $p['phone'], $p['name'] ?: null)->id;
        }

        return array_values(array_unique($ids));
    }

    protected function attach(Campaign $c, array $ids): void
    {
        $valid = Contact::where('workspace_id', $c->workspace_id)->whereIn('id', $ids)->pluck('id');
        foreach ($valid as $id) {
            CampaignContact::firstOrCreate(['campaign_id' => $c->id, 'contact_id' => $id], ['status' => 'queued']);
        }
    }

    public function show(Campaign $campaign)
    {
        abort_if($campaign->workspace_id !== Ws::id(), 404);

        return $campaign->load('agent:id,name', 'phoneNumber:id,number,nickname')->loadCount('contacts')
            ->setAttribute('rows', $campaign->contacts()->with('contact:id,phone,first_name,last_name,do_not_call', 'contact.calls:id')->orderBy('id')->limit(1000)->get())
            ->setAttribute('stats', $campaign->contacts()->selectRaw('status, count(*) n')->groupBy('status')->pluck('n', 'status'));
    }

    public function update(Request $r, Campaign $campaign)
    {
        $d = $r->validate($this->rules());
        if (isset($d['settings'])) {
            $d['settings'] = array_replace_recursive(self::DEFAULTS, $campaign->settings ?? [], $d['settings']);
            if (isset($r->settings['rules']['tags'])) {
                $d['settings']['rules']['tags'] = $r->settings['rules']['tags'];
            }
            if (isset($r->settings['window']['days'])) {
                $d['settings']['window']['days'] = $r->settings['window']['days'];
            }
        }
        if (array_key_exists('description', $d)) {
            $d['settings'] = array_merge($d['settings'] ?? $campaign->settings ?? [], ['description' => $d['description']]);
        }
        $campaign->update(collect($d)->except('contact_ids', 'list_ids', 'numbers', 'description')->all());
        $this->attach($campaign, $this->gather($d));

        return $this->show($campaign);
    }

    public function status(Request $r, Campaign $campaign)
    {
        $s = $r->validate(['status' => 'required|in:running,paused,completed,scheduled'])['status'];
        if (in_array($s, ['running', 'scheduled']) && $campaign->kind === 'phone_link') {
            abort_if(! $campaign->agent_id, 422, 'Pick an agent first.');
        } elseif (in_array($s, ['running', 'scheduled'])) {
            abort_if(! $campaign->agent_id || ! $campaign->phone_number_id, 422, 'Pick an agent and a phone number first.');
        }
        $campaign->update(['status' => $s]);

        return $this->show($campaign);
    }

    public function removeContact(Campaign $campaign, CampaignContact $row)
    {
        abort_if($row->campaign_id !== $campaign->id, 404);
        $row->delete();

        return $this->show($campaign);
    }

    // ---- Campaigns that call through Phone Link: the Phone Link page on the PC asks for the next person and reports back. ----

    /** The next person to call, or why there is nobody right now. */
    public function next(Request $r, Campaign $campaign)
    {
        abort_if($campaign->workspace_id !== Ws::id() || $campaign->kind !== 'phone_link', 404);
        abort_if(! $campaign->agent_id, 422, 'This campaign has no agent. Edit it and pick one.');
        // Start or go on only when the person pressed Start; a pause pressed on the report page stops the calling page after its current call.
        if ($campaign->status !== 'running' && ! $r->boolean('start')) {
            return ['paused' => true, 'message' => 'The campaign was paused. Press Start to go on.'];
        }
        if ($campaign->status !== 'running') {
            $campaign->update(['status' => 'running']);
        }
        $s = array_replace_recursive(self::DEFAULTS, $campaign->settings ?? []);
        // A call that was left open (page closed in the middle) goes back to the queue, or counts as done if they talked.
        foreach (CampaignContact::where('campaign_id', $campaign->id)->where('status', 'calling')->where('updated_at', '<', now()->subMinutes(20))->with('lastCall')->get() as $row) {
            $talked = collect($row->lastCall?->transcript ?? [])->where('role', 'user')->isNotEmpty();
            $row->update(['status' => $talked ? 'done' : 'queued']);
        }
        $now = now('Asia/Kolkata');
        $w = $s['window'];
        if (! in_array($now->dayOfWeekIso, $w['days'] ?? []) || $now->format('H:i') < $w['start'] || $now->format('H:i') >= $w['end']) {
            return ['wait' => 'outside_hours', 'message' => "This campaign calls only between {$w['start']} and {$w['end']} on the chosen days. It will go on from there."];
        }
        $skip = $s['skip_statuses'] ?? [];
        while (true) {
            $row = CampaignContact::where('campaign_id', $campaign->id)->where('status', 'queued')
                ->where(fn ($q) => $q->whereNull('next_attempt_at')->orWhere('next_attempt_at', '<=', now()))->with('contact')->orderBy('next_attempt_at')->orderBy('id')->first();
            if (! $row) {
                break;
            }
            $c = $row->contact;
            if (! $c?->phone || (($s['skip_dnc'] ?? true) && $c->do_not_call) || in_array($c->status, $skip)) {
                $row->update(['status' => 'skipped', 'outcome' => $c?->do_not_call ? 'do_not_call' : ($c?->status ?: null)]);
                continue;
            }
            $row->update(['status' => 'calling', 'attempts' => $row->attempts + 1]);

            return ['row' => $row->only('id', 'attempts'), 'contact' => $c->only('id', 'phone', 'first_name', 'last_name'), 'name' => trim($c->first_name.' '.$c->last_name),
                'gap_sec' => (int) ($s['gap_sec'] ?? 10), 'left' => CampaignContact::where('campaign_id', $campaign->id)->where('status', 'queued')->count()];
        }
        $later = CampaignContact::where('campaign_id', $campaign->id)->where('status', 'queued')->min('next_attempt_at');
        if ($later) {
            return ['wait' => 'retry_later', 'at' => $later, 'message' => 'Everyone was called. People who did not answer get another call at '.\Carbon\Carbon::parse($later)->tz('Asia/Kolkata')->format('g:i A').'.'];
        }
        if (! CampaignContact::where('campaign_id', $campaign->id)->where('status', 'calling')->exists()) {
            $campaign->update(['status' => 'completed']);
        }

        return ['done' => true, 'message' => 'Everyone in this campaign has been called.'];
    }

    /** What happened with one person: the call's uid, and whether they answered. */
    public function result(Request $r, Campaign $campaign, CampaignContact $row)
    {
        abort_if($campaign->workspace_id !== Ws::id() || $row->campaign_id !== $campaign->id, 404);
        $d = $r->validate(['call_uid' => 'nullable|string|max:60', 'answered' => 'required|boolean', 'failed' => 'nullable|boolean']);
        $call = ! empty($d['call_uid']) ? \App\Models\Call::where('workspace_id', $campaign->workspace_id)->where('uid', $d['call_uid'])->first() : null;
        if ($call && ! $call->campaign_id) {
            $call->update(['campaign_id' => $campaign->id, 'contact_id' => $call->contact_id ?: $row->contact_id]);
        }
        $s = array_replace_recursive(self::DEFAULTS, $campaign->settings ?? []);
        $u = ['last_call_id' => $call?->id ?? $row->last_call_id];
        if ($d['answered']) {
            $u['status'] = 'done';
            $u['outcome'] = $row->outcome ?: ($call?->analysis['custom']['lead_status'] ?? null);
        } elseif ($row->attempts <= (int) ($s['retries'] ?? 1)) {
            $u += ['status' => 'queued', 'next_attempt_at' => now()->addMinutes(max(5, (int) ($s['retry_gap_min'] ?? 60))), 'outcome' => ! empty($d['failed']) ? 'failed' : 'no_answer'];
        } else {
            $u += ['status' => 'failed', 'outcome' => ! empty($d['failed']) ? 'failed' : 'no_answer'];
        }
        $row->update($u);
        if (! $d['answered'] && $row->contact) {
            $row->contact->update(['last_called_at' => now()] + (in_array($row->contact->status, ['new', 'no_answer']) ? ['status' => 'no_answer'] : []));
        }

        return ['ok' => true];
    }

    /** The campaign report: how many people said what, and the list of people. */
    public function report(Request $r, Campaign $campaign)
    {
        abort_if($campaign->workspace_id !== Ws::id(), 404);
        $rows = $campaign->contacts()->with('contact:id,phone,first_name,last_name,status,app_status,need,best_time,do_not_call', 'lastCall:id,uid,analysis,duration_ms,created_at,ended_at')->orderBy('id')->get();
        $out = $rows->map(fn ($x) => [
            'id' => $x->id, 'status' => $x->status, 'attempts' => $x->attempts, 'outcome' => $x->outcome ?: ($x->status === 'queued' && ! $x->attempts ? 'waiting' : ($x->status === 'calling' ? 'calling' : ($x->status === 'skipped' ? 'skipped' : ($x->lastCall?->analysis['custom']['lead_status'] ?? 'unclear')))),
            'next_attempt_at' => $x->next_attempt_at, 'contact' => $x->contact, 'call_uid' => $x->lastCall?->uid, 'called_at' => $x->lastCall?->created_at, 'duration_ms' => $x->lastCall?->duration_ms,
            'summary' => $x->lastCall?->analysis['summary'] ?? null, 'app_status' => $x->lastCall?->analysis['custom']['app_status'] ?? $x->contact?->app_status, 'need' => $x->lastCall?->analysis['custom']['main_need'] ?? $x->contact?->need,
            'best_time' => $x->lastCall?->analysis['custom']['best_time'] ?? $x->contact?->best_time,
        ]);
        $talked = $rows->filter(fn ($x) => $x->status === 'done');

        return [
            'campaign' => $campaign->load('agent:id,name')->only('id', 'name', 'status', 'kind', 'agent', 'settings', 'created_at', 'agent_id'),
            'total' => $rows->count(), 'called' => $rows->where('attempts', '>', 0)->count(), 'answered' => $talked->count(),
            'waiting' => $rows->whereIn('status', ['queued', 'calling'])->count(),
            'outcomes' => $out->countBy('outcome'), 'app' => $out->whereNotNull('app_status')->countBy('app_status'),
            'minutes' => round($rows->sum(fn ($x) => $x->lastCall?->duration_ms ?? 0) / 60000, 1),
            'rows' => $out->values(),
        ];
    }

    /** Download the report as a spreadsheet (CSV). */
    public function exportReport(Request $r, Campaign $campaign)
    {
        $rep = $this->report($r, $campaign);
        $csv = "name,phone,result,app,need,best_time,tries,called_at,summary\n";
        foreach ($rep['rows'] as $x) {
            $csv .= implode(',', array_map(fn ($v) => '"'.str_replace('"', '""', (string) $v).'"', [trim(($x['contact']->first_name ?? '').' '.($x['contact']->last_name ?? '')), $x['contact']->phone ?? '', $x['outcome'], $x['app_status'], $x['need'], $x['best_time'], $x['attempts'], $x['called_at'], $x['summary']]))."\n";
        }

        return response($csv, 200, ['Content-Type' => 'text/csv', 'Content-Disposition' => 'attachment; filename="campaign-'.$campaign->id.'.csv"']);
    }

    /** Make a list from the people with chosen results, for example everyone interested, to call them with another agent. */
    public function saveList(Request $r, Campaign $campaign)
    {
        abort_if($campaign->workspace_id !== Ws::id(), 404);
        $d = $r->validate(['name' => 'required|string|max:120', 'outcomes' => 'required|array|min:1', 'outcomes.*' => 'string']);
        $ids = collect($this->report($r, $campaign)['rows'])->whereIn('outcome', $d['outcomes'])->pluck('contact.id')->filter()->unique();
        $list = \App\Models\ContactList::create(['workspace_id' => $campaign->workspace_id, 'name' => $d['name'], 'description' => 'From campaign "'.$campaign->name.'"']);
        $list->contacts()->syncWithoutDetaching($ids->all());

        return $list->loadCount('contacts');
    }

    /** Put people who did not answer (or all who failed) back in the queue now. */
    public function requeue(Request $r, Campaign $campaign)
    {
        abort_if($campaign->workspace_id !== Ws::id(), 404);
        $n = CampaignContact::where('campaign_id', $campaign->id)->where(fn ($q) => $q->whereIn('outcome', ['no_answer', 'failed'])->orWhere('status', 'failed'))
            ->update(['status' => 'queued', 'next_attempt_at' => null, 'attempts' => 0]);
        if ($n && $campaign->status === 'completed') {
            $campaign->update(['status' => 'paused']);
        }

        return ['requeued' => $n];
    }

    public function destroy(Campaign $campaign)
    {
        abort_if($campaign->workspace_id !== Ws::id(), 404);
        $campaign->delete();

        return ['ok' => true];
    }
}
