<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Campaign;
use App\Models\CampaignLead;
use App\Models\Contact;
use App\Models\LinkedinAccount;
use App\Services\AiService;
use App\Services\Personalizer;
use App\Services\Seeder;
use App\Support\Ws;
use Illuminate\Http\Request;

class CampaignController extends Controller
{
    public const TYPES = ['warmup', 'invitation', 'message', 'inmail', 'email_finder', 'sequence'];

    public static function stats(Campaign $c): array
    {
        $leadCounts = $c->leads()->selectRaw('status, count(*) n')->groupBy('status')->pluck('n', 'status');
        $acts = Activity::where('campaign_id', $c->id)->whereIn('status', ['done', 'simulated'])
            ->selectRaw('type, count(*) n')->groupBy('type')->pluck('n', 'type');
        $invites = (int) ($acts['invite'] ?? 0);
        $accepted = $c->leads()->whereNotNull('accepted_at')->count();
        $messaged = $c->leads()->whereIn('id', Activity::where('campaign_id', $c->id)->whereIn('type', ['message', 'inmail', 'email'])->whereIn('status', ['done', 'simulated'])->select('campaign_lead_id'))->count();
        $replied = $c->leads()->whereNotNull('replied_at')->count();
        $interested = $c->leads()->whereHas('contact', fn ($q) => $q->whereIn('lead_status', ['interested', 'meeting', 'won']))->count();
        $total = (int) $leadCounts->sum();

        return [
            'leads' => $total,
            'by_status' => $leadCounts,
            'actions' => $acts,
            'visits' => (int) ($acts['visit'] ?? 0),
            'invites' => $invites,
            'accepted' => $accepted,
            'acceptance_rate' => $invites ? round($accepted / $invites * 100, 1) : 0,
            'messages' => (int) (($acts['message'] ?? 0) + ($acts['inmail'] ?? 0)),
            'emails' => (int) ($acts['email'] ?? 0),
            'replied' => $replied,
            'reply_rate' => $messaged || $invites ? round($replied / max(1, max($messaged, $accepted)) * 100, 1) : 0,
            'interested' => $interested,
            'failed' => Activity::where('campaign_id', $c->id)->where('status', 'failed')->count(),
            'progress' => $total ? round((($leadCounts['completed'] ?? 0) + ($leadCounts['replied'] ?? 0) + ($leadCounts['skipped'] ?? 0)) / $total * 100) : 0,
        ];
    }

    public function index(Request $r)
    {
        $ws = Ws::id();
        if (\App\Support\Team::restricted($r->user())) {
            // Sales members only need the names of campaigns their leads came from (for filters).
            $mine = Campaign::where('workspace_id', $ws)->whereHas('leads.contact', fn ($w) => $w->where('assigned_to', $r->user()->id))
                ->orderByDesc('id')->get(['id', 'name', 'status']);

            return ['counts' => ['all' => $mine->count()], 'campaigns' => $mine];
        }
        $status = $r->input('status', 'all');
        $counts = Campaign::where('workspace_id', $ws)->selectRaw('status, count(*) n')->groupBy('status')->pluck('n', 'status');
        $counts['all'] = $counts->except('archived')->sum();
        $list = Campaign::where('workspace_id', $ws)
            ->when($status === 'all', fn ($q) => $q->where('status', '!=', 'archived'))
            ->when($status !== 'all', fn ($q) => $q->where('status', $status))
            ->when($r->filled('search'), fn ($q) => $q->whereRaw('lower(name) like ?', ['%'.strtolower($r->input('search')).'%']))
            ->with('linkedinAccount:id,name,timezone,avatar_url,status')
            ->latest()->get()
            ->map(fn ($c) => $c->toArray() + ['stats' => static::stats($c)]);

        return ['counts' => $counts, 'campaigns' => $list];
    }

    public function presets()
    {
        $out = [];
        foreach (self::TYPES as $t) {
            $out[$t] = Seeder::preset($t);
        }

        return $out;
    }

    public function store(Request $r)
    {
        $data = $r->validate([
            'name' => 'required|string|max:300',
            'type' => 'required|in:'.implode(',', self::TYPES),
            'channels' => 'nullable|in:linkedin,linkedin_email,email',
            'linkedin_account_id' => 'nullable|integer',
            'email_account_id' => 'nullable|integer',
            'steps' => 'nullable|array',
            'schedule' => 'nullable|array',
            'settings' => 'nullable|array',
            'min_icp_score' => 'nullable|integer|min:0|max:100',
        ]);
        $data['workspace_id'] = Ws::id();
        $data['created_by'] = $r->user()->id;
        $data['steps'] = $data['steps'] ?? Seeder::preset($data['type']);
        $data['settings'] = array_merge(['stop_on_reply' => true, 'skip_already_contacted' => true, 'skip_no_photo' => false], $data['settings'] ?? []);
        $data['linkedin_account_id'] = $data['linkedin_account_id'] ?? LinkedinAccount::where('workspace_id', Ws::id())->value('id');
        $c = Campaign::create($data)->refresh();

        return $this->show($c);
    }

    public function show(Campaign $campaign)
    {
        return $campaign->load(['linkedinAccount:id,name,timezone,status', 'emailAccount:id,email'])->toArray() + ['stats' => static::stats($campaign)];
    }

    public function update(Request $r, Campaign $campaign)
    {
        $data = $r->validate([
            'name' => 'sometimes|string|max:300',
            'channels' => 'nullable|in:linkedin,linkedin_email,email',
            'linkedin_account_id' => 'nullable|integer',
            'email_account_id' => 'nullable|integer',
            'steps' => 'sometimes|array',
            'schedule' => 'sometimes|array',
            'settings' => 'sometimes|array',
            'min_icp_score' => 'nullable|integer|min:0|max:100',
        ]);
        $campaign->update($data);

        return $this->show($campaign->fresh());
    }

    public function destroy(Campaign $campaign)
    {
        $campaign->delete();

        return ['ok' => true];
    }

    public function setStatus(Request $r, Campaign $campaign)
    {
        $status = $r->validate(['status' => 'required|in:running,paused,archived,draft'])['status'];
        if ($status === 'running') {
            abort_unless($campaign->linkedin_account_id, 422, 'Pick a LinkedIn account first.');
            $searching = ($campaign->settings['lead_search']['enabled'] ?? false) && trim((string) ($campaign->settings['lead_search']['keywords'] ?? '')) !== '';
            abort_unless($searching || $campaign->leads()->exists(), 422, 'Add leads, or turn on "Find people on LinkedIn", before launching.');
            abort_unless(! empty($campaign->steps), 422, 'Add at least one step.');
            if (! $campaign->started_at) {
                $campaign->started_at = now();
            }
            $campaign->completed_at = null;
            $campaign->leads()->where('status', 'queued')->whereNull('next_action_at')->update(['next_action_at' => now()]);
        }
        $campaign->status = $status;
        $campaign->save();

        return $this->show($campaign);
    }

    /** "Stop finding new leads" / "Resume finding": only the LinkedIn search; steps keep running. */
    public function setFinding(Request $r, Campaign $campaign)
    {
        $stopped = (bool) $r->validate(['stopped' => 'required|boolean'])['stopped'];
        $settings = $campaign->settings ?? [];
        $settings['finding_stopped'] = $stopped;
        $campaign->settings = $settings;
        if (! $stopped && $campaign->status === 'completed' && ($settings['lead_search']['enabled'] ?? false)) {
            $campaign->status = 'running';
            $campaign->completed_at = null;
        }
        $campaign->save();

        return $this->show($campaign);
    }

    public function duplicate(Campaign $campaign)
    {
        $copy = $campaign->replicate(['status', 'started_at', 'completed_at']);
        $copy->name = $campaign->name.' (copy)';
        $copy->status = 'draft';
        $copy->save();

        return $this->show($copy);
    }

    public function leads(Request $r, Campaign $campaign)
    {
        $q = $campaign->leads()->with('contact')
            ->when($r->filled('status'), fn ($q) => $q->where('status', $r->input('status')));
        // The number tiles: who was visited / invited / messaged, who accepted / replied, and when.
        $did = (string) $r->input('did');
        $types = ['visit' => ['visit'], 'invite' => ['invite'], 'message' => ['message', 'inmail']][$did] ?? null;
        if ($types) {
            $acts = Activity::where('campaign_id', $campaign->id)->whereIn('type', $types)->whereIn('status', ['done', 'simulated']);
            $q->whereIn('contact_id', (clone $acts)->select('contact_id'))
                ->addSelect(['did_at' => (clone $acts)->whereColumn('activities.contact_id', 'campaign_leads.contact_id')->selectRaw('max(activities.created_at)')])
                ->orderByDesc('did_at');
        } elseif ($did === 'accepted' || $did === 'replied') {
            $col = $did.'_at';
            $q->whereNotNull($col)->select(['campaign_leads.*', \DB::raw("$col as did_at")])->orderByDesc($col);
        }

        return $q->orderBy('id')->paginate(min(100, $r->integer('per_page', 25)));
    }

    /** Which of these contacts are already in another running campaign. */
    public function duplicates(Request $r, Campaign $campaign)
    {
        $ids = $this->resolveContactIds($r);

        return CampaignLead::whereIn('contact_id', $ids)->where('campaign_id', '!=', $campaign->id)
            ->whereIn('status', ['queued', 'in_progress', 'waiting'])
            ->whereHas('campaign', fn ($q) => $q->where('status', 'running'))
            ->with(['contact:id,first_name,last_name', 'campaign:id,name'])->get();
    }

    protected function resolveContactIds(Request $r): array
    {
        if ($r->filled('contact_ids')) {
            return array_map('intval', $r->input('contact_ids'));
        }
        $q = Contact::where('workspace_id', Ws::id())->where('blocked', false);
        if ($r->filled('list_id')) {
            $q->where('contact_list_id', $r->integer('list_id'));
        }
        if ($r->filled('min_icp')) {
            $q->where('icp_score', '>=', $r->integer('min_icp'));
        }
        if ($r->filled('connection_status')) {
            $q->whereIn('connection_status', explode(',', $r->input('connection_status')));
        }

        return $q->pluck('id')->all();
    }

    public function addLeads(Request $r, Campaign $campaign)
    {
        $ids = $this->resolveContactIds($r);
        $exclude = $r->input('exclude_ids', []);
        $added = 0;
        foreach (array_diff($ids, $exclude) as $id) {
            $lead = CampaignLead::firstOrCreate(['campaign_id' => $campaign->id, 'contact_id' => $id], [
                'status' => 'queued',
                'next_action_at' => $campaign->status === 'running' ? now() : null,
            ]);
            if ($lead->wasRecentlyCreated) {
                $added++;
            }
        }

        return ['added' => $added, 'total' => $campaign->leads()->count()];
    }

    public function removeLeads(Request $r, Campaign $campaign)
    {
        $ids = $r->validate(['lead_ids' => 'required|array'])['lead_ids'];
        $campaign->leads()->whereIn('id', $ids)->delete();

        return ['ok' => true];
    }

    public function activity(Campaign $campaign)
    {
        return Activity::where('campaign_id', $campaign->id)->with('contact:id,first_name,last_name,headline')->latest()->limit(200)->get();
    }

    /** Daily chart for one campaign. */
    public function chart(Campaign $campaign)
    {
        return Activity::where('campaign_id', $campaign->id)->whereIn('status', ['done', 'simulated'])
            ->where('created_at', '>=', now(config('app.display_timezone'))->subDays(13)->startOfDay()->utc())
            ->selectRaw("to_char((created_at at time zone 'UTC') at time zone '".config('app.display_timezone')."', 'YYYY-MM-DD') d, type, count(*) n")->groupBy('d', 'type')->get();
    }

    /** A/B variant performance for invite / message steps. */
    public function variants(Campaign $campaign)
    {
        $rows = Activity::where('campaign_id', $campaign->id)->whereIn('type', ['invite', 'message', 'inmail'])->whereIn('status', ['done', 'simulated'])
            ->get(['type', 'meta', 'campaign_lead_id']);
        $out = [];
        foreach ($rows as $a) {
            $v = $a->meta['variant'] ?? 'A';
            $k = $a->type.':'.$v;
            $out[$k] ??= ['type' => $a->type, 'variant' => $v, 'sent' => 0, 'accepted' => 0];
            $out[$k]['sent']++;
            if (! empty($a->meta['accepted'])) {
                $out[$k]['accepted']++;
            }
        }

        return array_values($out);
    }

    /** Preview a message for a sample contact. */
    public function preview(Request $r)
    {
        $data = $r->validate(['text' => 'nullable|string', 'contact_id' => 'nullable|integer', 'ai' => 'boolean', 'kind' => 'nullable|string', 'account_id' => 'nullable|integer', 'instructions' => 'nullable|string']);
        $contact = Contact::where('workspace_id', Ws::id())->find($data['contact_id'] ?? 0)
            ?? Contact::where('workspace_id', Ws::id())->orderByDesc('icp_score')->first()
            ?? new Contact(['first_name' => 'Alex', 'last_name' => 'Morgan', 'company' => 'Northwind Logistics', 'job_title' => 'Founder & CEO', 'industry' => 'Logistics']);
        $account = LinkedinAccount::find($data['account_id'] ?? 0) ?? LinkedinAccount::where('workspace_id', Ws::id())->first();
        $text = ! empty($data['ai'])
            ? AiService::writeMessage($account?->knowledgeBase, $contact, $data['kind'] ?? 'message', $data['instructions'] ?? null)
            : Personalizer::render($data['text'] ?? '', $contact, $account);

        return ['text' => $text, 'contact' => $contact->only(['id', 'first_name', 'last_name', 'company', 'job_title'])];
    }
}
