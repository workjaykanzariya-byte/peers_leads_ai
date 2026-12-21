<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Contact;
use App\Services\LeadImport;
use App\Services\Leads;
use App\Support\Ws;
use Illuminate\Http\Request;

class ContactController extends Controller
{
    public function index(Request $r)
    {
        $q = $this->filtered($r)->withCount('calls')->withMax('calls', 'created_at')->with('lists:id,name');
        $sort = ['last_called' => 'last_called_at', 'name' => 'first_name', 'added' => 'id'][$r->input('sort')] ?? 'id';

        return $q->orderByRaw($sort === 'last_called_at' ? 'last_called_at desc nulls last' : ($sort === 'first_name' ? 'first_name asc nulls last' : 'id desc'))->paginate(min(200, $r->integer('per_page', 50)));
    }

    /** Leads that match the filters on the Leads page. */
    protected function filtered(Request $r)
    {
        $q = Contact::where('workspace_id', Ws::id());
        if ($r->filled('status')) {
            $q->whereIn('status', explode(',', $r->status));
        }
        if ($r->filled('app_status')) {
            $q->where('app_status', $r->app_status);
        }
        if ($r->filled('list_id')) {
            $q->whereIn('id', \Illuminate\Support\Facades\DB::table('ai_list_contacts')->where('list_id', $r->integer('list_id'))->select('contact_id'));
        }
        if ($r->filled('campaign_id')) {
            $q->whereIn('id', \App\Models\CampaignContact::where('campaign_id', $r->integer('campaign_id'))->select('contact_id'));
        }
        if ($r->filled('called')) {
            $r->boolean('called') ? $q->whereNotNull('last_called_at') : $q->whereNull('last_called_at');
        }
        if ($r->filled('search')) {
            $s = "%{$r->search}%";
            $q->where(fn ($w) => $w->where('phone', 'ilike', $s)->orWhere('first_name', 'ilike', $s)->orWhere('last_name', 'ilike', $s)->orWhere('email', 'ilike', $s)->orWhere('need', 'ilike', $s));
        }
        if ($r->filled('tag')) {
            $q->whereJsonContains('tags', $r->tag);
        }
        if ($r->filled('dnc')) {
            $q->where('do_not_call', $r->boolean('dnc'));
        }

        return $q;
    }

    /** Counts for the boxes at the top of the Leads page. */
    public function summary(Request $r)
    {
        $base = Contact::where('workspace_id', Ws::id());

        return ['total' => (clone $base)->count(), 'statuses' => (clone $base)->selectRaw('status, count(*) n')->groupBy('status')->pluck('n', 'status'),
            'app' => (clone $base)->whereNotNull('app_status')->selectRaw('app_status, count(*) n')->groupBy('app_status')->pluck('n', 'app_status'),
            'called_today' => (clone $base)->where('last_called_at', '>=', now('Asia/Kolkata')->startOfDay()->utc())->count()];
    }

    /** One action on many leads: change their status, add them to a list, take them off a list, or delete them. */
    public function bulk(Request $r)
    {
        $d = $r->validate(['ids' => 'nullable|array', 'ids.*' => 'integer', 'all' => 'nullable|boolean', 'filters' => 'nullable|array',
            'action' => 'required|in:status,add_to_list,remove_from_list,delete', 'value' => 'nullable']);
        $q = ! empty($d['all']) ? $this->filtered(new Request($d['filters'] ?? [])) : Contact::where('workspace_id', Ws::id())->whereIn('id', $d['ids'] ?? []);
        $ids = $q->pluck('id');
        $n = $ids->count();
        if ($d['action'] === 'status') {
            abort_unless(in_array($d['value'], \App\Services\Leads::STATUSES), 422, 'Unknown status.');
            Contact::whereIn('id', $ids)->update(['status' => $d['value'], 'do_not_call' => $d['value'] === 'do_not_call']);
        } elseif (in_array($d['action'], ['add_to_list', 'remove_from_list'])) {
            $list = \App\Models\ContactList::where('workspace_id', Ws::id())->findOrFail((int) $d['value']);
            $d['action'] === 'add_to_list' ? $list->contacts()->syncWithoutDetaching($ids->all()) : $list->contacts()->detach($ids->all());
        } else {
            Contact::whereIn('id', $ids)->delete();
        }

        return ['done' => $n];
    }

    protected function rules(): array
    {
        return ['phone' => 'nullable|string|max:20', 'first_name' => 'nullable|string|max:80', 'last_name' => 'nullable|string|max:80', 'email' => 'nullable|email|max:160',
            'tags' => 'nullable|array', 'fields' => 'nullable|array', 'do_not_call' => 'nullable|boolean', 'memory' => 'nullable|string|max:4000', 'external_id' => 'nullable|string|max:120',
            'status' => 'nullable|in:'.implode(',', \App\Services\Leads::STATUSES), 'notes' => 'nullable|string|max:4000', 'need' => 'nullable|string|max:250', 'best_time' => 'nullable|string|max:250',
            'list_ids' => 'nullable|array', 'list_ids.*' => 'integer'];
    }

    public function store(Request $r)
    {
        $d = $r->validate($this->rules());
        if (! empty($d['phone'])) {
            $d['phone'] = PhoneController::e164($d['phone']);
        }

        if (! empty($d['phone']) && Contact::where('workspace_id', Ws::id())->where('phone', 'like', '%'.\App\Services\Leads::phoneKey($d['phone']))->exists()) {
            abort(422, 'A lead with this phone number already exists. Search for it on the Leads page.');
        }
        $lists = $d['list_ids'] ?? null;
        unset($d['list_ids']);
        $d['do_not_call'] = ($d['do_not_call'] ?? false) || ($d['status'] ?? '') === 'do_not_call';
        $c = Contact::create($d + ['workspace_id' => Ws::id()]);
        if ($lists) {
            $c->lists()->sync(\App\Models\ContactList::where('workspace_id', Ws::id())->whereIn('id', $lists)->pluck('id'));
        }

        return $c->load('lists:id,name');
    }

    public function show(Contact $contact)
    {
        abort_if($contact->workspace_id !== Ws::id(), 404);

        return $contact->load(['lists:id,name', 'calls' => fn ($q) => $q->with('agent:id,name', 'campaign:id,name')->select('id', 'uid', 'contact_id', 'agent_id', 'campaign_id', 'channel', 'status', 'created_at', 'duration_ms', 'end_reason', 'analysis')->orderByDesc('id')->limit(50)]);
    }

    public function update(Request $r, Contact $contact)
    {
        abort_if($contact->workspace_id !== Ws::id(), 404);
        $d = $r->validate($this->rules());
        if (! empty($d['phone'])) {
            $d['phone'] = PhoneController::e164($d['phone']);
        }
        if (array_key_exists('list_ids', $d)) {
            $contact->lists()->sync(\App\Models\ContactList::where('workspace_id', Ws::id())->whereIn('id', $d['list_ids'] ?? [])->pluck('id'));
            unset($d['list_ids']);
        }
        if (isset($d['status']) && $d['status'] === 'do_not_call') {
            $d['do_not_call'] = true;
        } elseif (isset($d['status']) && $contact->status === 'do_not_call' && ! isset($d['do_not_call'])) {
            $d['do_not_call'] = false;
        }
        $contact->update($d);

        return $this->show($contact->fresh());
    }

    public function destroy(Contact $contact)
    {
        abort_if($contact->workspace_id !== Ws::id(), 404);
        $contact->delete();

        return ['ok' => true];
    }

    /** CSV with columns like phone, first_name, last_name, email, tags; other columns become fields. */
    /**
     * Import a CSV file or pasted numbers. With check=1 nothing is saved: it only says how many rows are fine, and why the others are not.
     * Only good rows are saved; bad rows are never half-added.
     */
    public function import(Request $r)
    {
        $r->validate(['file' => 'required_without:text|file|max:10240', 'text' => 'required_without:file|string|max:500000', 'list_id' => 'nullable|integer', 'check' => 'nullable|boolean']);
        $ws = Ws::id();
        $read = $r->hasFile('file') ? LeadImport::fromCsv($r->file('file')->getRealPath()) : LeadImport::fromText($r->input('text'));
        if ($read['error']) {
            abort(422, $read['error']);
        }
        if (! $read['rows']) {
            abort(422, 'No people found. Put one person on each row, under the column names.');
        }
        $checked = LeadImport::check($ws, $read['rows']);
        if ($r->boolean('check')) {
            return LeadImport::summary($checked) + ['columns' => $read['columns']];
        }
        $known = array_merge(LeadImport::PHONE_COLS, LeadImport::NAME_COLS, ['first_name', 'last_name', 'email', 'tags', 'notes', 'note', 'need', 'best_time']);
        $ids = [];
        $added = 0;
        $updated = 0;
        foreach ($checked as $row) {
            if (! in_array($row['status'], ['new', 'update'])) {
                continue;
            }
            $rec = $row['rec'];
            $split = $row['name'] !== '' ? Leads::splitName($row['name']) : [];
            $c = Contact::where('workspace_id', $ws)->where('phone', 'like', '%'.Leads::phoneKey($row['phone']))->first() ?? new Contact(['workspace_id' => $ws, 'phone' => $row['phone'], 'status' => 'new']);
            $c->exists ? $updated++ : $added++;
            $email = $rec['email'] ?? '';
            $c->fill(array_filter([
                'first_name' => ($row['first_name'] ?? '') ?: ($split['first_name'] ?? null),
                'last_name' => ($row['last_name'] ?? '') ?: ($split['last_name'] ?? null),
                'email' => filter_var($email, FILTER_VALIDATE_EMAIL) ? $email : null,
                'tags' => ! empty($rec['tags']) ? array_map('trim', explode(';', str_replace(',', ';', $rec['tags']))) : null,
                'fields' => array_merge($c->fields ?? [], array_filter(array_diff_key($rec, array_flip($known)), fn ($v) => $v !== '')) ?: null,
                'notes' => ($rec['notes'] ?? '') ?: ($rec['note'] ?? null),
                'need' => $rec['need'] ?? null,
                'best_time' => $rec['best_time'] ?? null,
            ], fn ($v) => $v !== null && $v !== ''))->save();
            $ids[] = $c->id;
        }
        if ($r->filled('list_id') && ($list = \App\Models\ContactList::where('workspace_id', $ws)->find($r->integer('list_id')))) {
            $list->contacts()->syncWithoutDetaching($ids);
        }
        $skipped = collect($checked)->whereIn('status', ['invalid', 'repeat'])->count();

        return ['imported' => count($ids), 'added' => $added, 'updated' => $updated, 'skipped' => $skipped, 'ids' => $ids];
    }

    public function export(Request $r)
    {
        $rows = $this->filtered($r)->with('lists:id,name')->orderBy('id')->get();
        $out = "phone,first_name,last_name,email,status,app_status,need,best_time,last_called_at,lists,notes,tags,do_not_call,external_id\n";
        foreach ($rows as $c) {
            $out .= implode(',', array_map(fn ($v) => '"'.str_replace('"', '""', (string) $v).'"', [$c->phone, $c->first_name, $c->last_name, $c->email, $c->status, $c->app_status, $c->need, $c->best_time, $c->last_called_at?->tz('Asia/Kolkata')->format('Y-m-d H:i'), $c->lists->pluck('name')->implode('; '), $c->notes, implode(';', $c->tags ?? []), $c->do_not_call ? 'yes' : 'no', $c->external_id]))."\n";
        }

        return response($out, 200, ['Content-Type' => 'text/csv', 'Content-Disposition' => 'attachment; filename="peers-ai-contacts.csv"']);
    }
}
