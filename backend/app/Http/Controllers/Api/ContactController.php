<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Contact;
use App\Models\ContactList;
use App\Models\DncEntry;
use App\Models\LinkedinAccount;
use App\Services\Drivers\Drivers;
use App\Services\EmailFinder;
use App\Services\IcpScorer;
use App\Support\Team;
use App\Support\Ws;
use Illuminate\Http\Request;

/** Contacts, lists, connections, do-not-contact list, import and export. */
class ContactController extends Controller
{
    protected function query(Request $r)
    {
        $q = Team::contacts(Contact::where('workspace_id', Ws::id()), $r->user());
        if ($r->filled('assigned_to')) {
            $r->input('assigned_to') === 'none' ? $q->whereNull('contacts.assigned_to') : $q->where('contacts.assigned_to', $r->integer('assigned_to'));
        }
        if ($r->filled('list_id')) {
            $l = $r->input('list_id');
            if ($l === 'none') {
                $q->whereNull('contact_list_id');
            } elseif ($l === 'connections') {
                $r->filled('account_id')
                    ? $q->whereHas('accountLinks', fn ($w) => $w->where('linkedin_account_id', $r->integer('account_id'))->where('status', 'connected'))
                    : $q->where(fn ($w) => $w->where('connection_status', 'connected')->orWhereHas('accountLinks', fn ($x) => $x->where('status', 'connected')));
            } else {
                $q->where('contact_list_id', (int) $l);
            }
        }
        if ($r->filled('campaign_id')) {
            $cid = $r->input('campaign_id');
            $cid === 'none'
                ? $q->whereDoesntHave('campaignLeads')
                : $q->whereHas('campaignLeads', fn ($w) => $w->where('campaign_id', (int) $cid));
        }
        if ($r->filled('search')) {
            $s = '%'.strtolower($r->input('search')).'%';
            $q->where(function ($w) use ($s) {
                $w->whereRaw("lower(coalesce(first_name,'') || ' ' || coalesce(last_name,'')) like ?", [$s])
                    ->orWhereRaw("lower(coalesce(headline,'')) like ?", [$s])
                    ->orWhereRaw("lower(coalesce(job_title,'')) like ?", [$s])
                    ->orWhereRaw("lower(coalesce(company,'')) like ?", [$s]);
            });
        }
        $q->where('blocked', $r->boolean('blocked'));
        $acc = $r->filled('account_id') ? $r->integer('account_id') : null;
        if ($r->filled('connection_status')) {
            $st = explode(',', $r->input('connection_status'));
            // With an account picked, use that account's own connection status.
            $acc ? $q->whereHas('accountLinks', fn ($w) => $w->where('linkedin_account_id', $acc)->whereIn('status', $st))
                : $q->whereIn('connection_status', $st);
        }
        if ($r->filled('lead_status')) {
            $q->whereIn('lead_status', explode(',', $r->input('lead_status')));
        }
        if ($r->filled('min_icp')) {
            $q->where('icp_score', '>=', $r->integer('min_icp'));
        }
        if ($r->filled('max_icp')) {
            $q->where('icp_score', '<=', $r->integer('max_icp'));
        }
        if ($r->filled('tag')) {
            $q->whereJsonContains('tags', $r->input('tag'));
        }
        if ($r->filled('location')) {
            $q->whereRaw('lower(location) like ?', ['%'.strtolower($r->input('location')).'%']);
        }
        if ($acc) {
            $q->where(fn ($w) => $w->where('linkedin_account_id', $acc)->orWhereHas('accountLinks', fn ($x) => $x->where('linkedin_account_id', $acc)));
        }
        if ($r->filled('open_profile')) {
            $q->where('is_open_profile', true);
        }
        if ($r->filled('has_email')) {
            $q->whereNotNull('email');
        }

        return $q;
    }

    public function index(Request $r)
    {
        $sort = in_array($r->input('sort'), ['icp_score', 'created_at', 'first_name', 'connected_at', 'company']) ? $r->input('sort') : 'created_at';
        $dir = $r->input('dir') === 'asc' ? 'asc' : 'desc';

        return $this->query($r)->with(['list:id,name', 'campaignLeads:id,contact_id,campaign_id,status', 'campaignLeads.campaign:id,name', 'assignee:id,name'])->orderByRaw("$sort $dir nulls last")->orderBy('id', 'desc')
            ->paginate(min(100, $r->integer('per_page', 25)));
    }

    public function show(Contact $contact)
    {
        return $contact->load(['list:id,name', 'linkedinAccount:id,name', 'assignee:id,name'])->toArray() + [
            'timeline' => Activity::where('contact_id', $contact->id)->with('campaign:id,name')->latest()->limit(100)->get(),
            'campaigns' => $contact->campaignLeads()->with('campaign:id,name,status')->get(),
            'conversations' => $contact->conversations()->get(['id', 'channel', 'category', 'last_message_at']),
        ];
    }

    protected function browserAccount(Contact $contact): \App\Models\LinkedinAccount
    {
        $acc = \App\Models\LinkedinAccount::where('workspace_id', $contact->workspace_id)->where('driver', 'browser')
            ->orderByRaw('id = ? desc', [(int) $contact->linkedin_account_id])->orderByRaw("status = 'connected' desc")->first();
        abort_unless($acc, 422, 'Connect a LinkedIn account first.');

        return $acc;
    }

    /** Re-read one person's photo, Contact info and company page from LinkedIn (about 20-30 seconds). */
    public function refreshDetails(Contact $contact)
    {
        abort_unless($contact->linkedin_url, 422, 'This contact has no LinkedIn profile.');
        $r = (new \App\Services\Drivers\BrowserDriver())->details($this->browserAccount($contact), $contact);
        if (! ($r['ok'] ?? false)) {
            $err = (string) ($r['error'] ?? 'failed');
            abort(str_starts_with($err, 'busy') ? 409 : 422, str_starts_with($err, 'busy') ? 'LinkedIn is busy with your campaign. Try again in a minute.' : $err);
        }
        \App\Services\ProfileDetails::apply($contact, $r);

        return $this->show($contact->fresh());
    }

    /** Update photos and details for many contacts in the background (all without a photo, or the ids given). */
    public function refreshMany(Request $r)
    {
        $ids = $r->input('ids', []);
        $any = Contact::where('workspace_id', Ws::id())->first();
        abort_unless($any, 422, 'No contacts yet.');
        $acc = $this->browserAccount($any);
        \App\Services\BackgroundTask::start($acc, 'refresh_details', ['workspace_id' => Ws::id(), 'ids' => $ids]);

        return ['background' => true, 'account_id' => $acc->id];
    }

    /** The person's recent LinkedIn posts, read live from their activity page and kept on the contact. */
    public function posts(Contact $contact)
    {
        $acc = \App\Models\LinkedinAccount::where('workspace_id', $contact->workspace_id)->where('driver', 'browser')
            ->orderByRaw('id = ? desc', [(int) $contact->linkedin_account_id])->orderByRaw("status = 'connected' desc")->first();
        abort_unless($acc && $contact->linkedin_url, 422, 'Connect a LinkedIn account first.');
        $r = (new \App\Services\Drivers\BrowserDriver())->posts($acc, $contact);
        if (! ($r['ok'] ?? false)) {
            $err = (string) ($r['error'] ?? 'failed');
            abort(str_starts_with($err, 'busy') ? 409 : 422, str_starts_with($err, 'busy') ? 'LinkedIn is busy with your campaign. Try again in a minute.' : $err);
        }
        $custom = $contact->custom_fields ?? [];
        $custom['linkedin_posts'] = ['fetched_at' => now()->toIso8601String(), 'posts' => $r['posts'] ?? []];
        $contact->custom_fields = $custom;
        $contact->save();

        return $custom['linkedin_posts'];
    }

    protected function fields(): array
    {
        return ['first_name', 'last_name', 'headline', 'job_title', 'company', 'industry', 'location', 'company_size', 'linkedin_url', 'email', 'phone', 'website', 'about', 'tags', 'lead_status', 'contact_list_id', 'is_open_profile', 'notes'];
    }

    public function store(Request $r)
    {
        $data = $r->validate([
            'first_name' => 'required|string', 'last_name' => 'nullable|string', 'headline' => 'nullable|string', 'job_title' => 'nullable|string',
            'company' => 'nullable|string', 'industry' => 'nullable|string', 'location' => 'nullable|string', 'company_size' => 'nullable|string',
            'linkedin_url' => 'nullable|string', 'email' => 'nullable|email', 'phone' => 'nullable|string', 'website' => 'nullable|string',
            'tags' => 'nullable|array', 'contact_list_id' => 'nullable|integer', 'is_open_profile' => 'boolean',
        ]);
        $c = $this->upsert($data + ['source' => 'manual']);

        return $c;
    }

    public function update(Request $r, Contact $contact)
    {
        // Sales members can update their lead's details and notes, not who owns it or whether it is blocked.
        $data = Team::restricted($r->user())
            ? $r->only(['email', 'phone', 'website', 'notes', 'tags', 'lead_status', 'extra_phones'])
            : $r->only(array_merge($this->fields(), ['blocked', 'connection_status', 'extra_phones']));
        if (array_key_exists('extra_phones', $data)) {
            $r->validate(['extra_phones' => 'nullable|array|max:20', 'extra_phones.*.number' => 'nullable|string|max:40', 'extra_phones.*.label' => 'nullable|string|max:40']);
            $data['extra_phones'] = collect($data['extra_phones'] ?? [])->map(fn ($p) => ['number' => trim((string) ($p['number'] ?? '')), 'label' => trim((string) ($p['label'] ?? '')) ?: null])
                ->filter(fn ($p) => $p['number'] !== '')->values()->all();
        }
        if ($r->has('assigned_to') && ! Team::restricted($r->user())) {
            $to = $r->input('assigned_to') ? \App\Models\User::where('active', true)->findOrFail($r->integer('assigned_to'))->id : null;
            Team::assign([$contact->id], $to);
        }
        $contact->update($data);
        if (array_intersect(array_keys($data), ['job_title', 'headline', 'industry', 'location', 'company_size'])) {
            IcpScorer::apply($contact);
        }

        return $contact->fresh();
    }

    /** Insert or merge by LinkedIn URL / public id. */
    protected function upsert(array $p, ?array $icp = null): Contact
    {
        return \App\Services\ContactStore::upsert($p, Ws::id(), $icp);
    }

    /** Import: CSV rows (already parsed in the browser), profile URLs, or a LinkedIn / Sales Navigator search URL. */
    public function import(Request $r)
    {
        $data = $r->validate([
            'mode' => 'required|in:csv,urls,search,manual',
            'list_id' => 'nullable|integer',
            'new_list_name' => 'nullable|string|max:120',
            'rows' => 'nullable|array',
            'urls' => 'nullable|string',
            'search_url' => 'nullable|string',
            'limit' => 'nullable|integer|min:1|max:1000',
            'account_id' => 'nullable|integer',
            'tags' => 'nullable|array',
        ]);
        $listId = $data['list_id'] ?? null;
        if (! $listId && ! empty($data['new_list_name'])) {
            $listId = ContactList::create(['workspace_id' => Ws::id(), 'name' => $data['new_list_name'], 'source' => $data['mode']])->id;
        }
        $icp = IcpScorer::profile();
        $profiles = [];
        $source = $data['mode'];
        if ($data['mode'] === 'csv' || $data['mode'] === 'manual') {
            $profiles = $data['rows'] ?? [];
        } elseif ($data['mode'] === 'urls') {
            foreach (preg_split('/[\s,]+/', $data['urls'] ?? '') as $u) {
                if (preg_match('#linkedin\.com/(in|sales/lead|sales/people)/([^/?\s]+)#i', $u, $m)) {
                    $slug = $m[2];
                    $nameParts = array_slice(explode('-', preg_replace('/-[0-9a-f]{5,}$/i', '', $slug)), 0, 2);
                    $profiles[] = ['linkedin_url' => 'https://www.linkedin.com/in/'.$slug.'/', 'public_id' => $slug, 'first_name' => ucfirst($nameParts[0] ?? ''), 'last_name' => ucfirst($nameParts[1] ?? '')];
                }
            }
        } else {
            $account = LinkedinAccount::where('workspace_id', Ws::id())->find($data['account_id'] ?? 0) ?? LinkedinAccount::where('workspace_id', Ws::id())->first();
            abort_unless($account, 422, 'Add a LinkedIn account first');
            if ($account->driver === 'browser') {
                // Real account: search LinkedIn in the background (takes a minute or two).
                \App\Services\BackgroundTask::start($account, 'import_search', [
                    'url' => $data['search_url'] ?? '', 'limit' => min($data['limit'] ?? 25, 200),
                    'list_id' => $listId, 'tags' => $data['tags'] ?? [], 'workspace_id' => Ws::id(),
                ]);

                return ['imported' => 0, 'list_id' => $listId, 'background' => true, 'simulated' => false];
            }
            $profiles = Drivers::for($account)->search($account, $data['search_url'] ?? '', $data['limit'] ?? 25);
            $source = str_contains((string) ($data['search_url'] ?? ''), '/sales/') ? 'sales_navigator' : 'linkedin_search';
        }

        $dnc = 0;
        $count = 0;
        $allowed = array_merge($this->fields(), ['public_id', 'is_premium', 'avatar_url', 'custom_fields']);
        foreach ($profiles as $p) {
            $p = array_intersect_key(array_change_key_case((array) $p, CASE_LOWER), array_flip($allowed));
            if (empty($p['first_name']) && empty($p['linkedin_url']) && empty($p['email'])) {
                continue;
            }
            if (isset($p['tags']) && is_string($p['tags'])) {
                $p['tags'] = array_filter(array_map('trim', explode(',', $p['tags'])));
            }
            $p['tags'] = array_values(array_unique(array_merge($p['tags'] ?? [], $data['tags'] ?? [])));
            $p['contact_list_id'] = $listId;
            $p['source'] = $source;
            $c = $this->upsert($p, $icp);
            if (\App\Services\Dnc::blocks($c)) {
                $dnc++;
            }
            $count++;
        }

        return ['imported' => $count, 'list_id' => $listId, 'on_dnc' => $dnc, 'simulated' => $source !== 'csv' && $source !== 'urls' && ! Drivers::liveMode()];
    }

    public function export(Request $r)
    {
        $rows = $this->query($r)->orderBy('id')->get();
        $cols = ['first_name', 'last_name', 'job_title', 'headline', 'company', 'industry', 'location', 'linkedin_url', 'email', 'phone', 'other_phones', 'website', 'icp_score', 'connection_status', 'lead_status', 'tags'];
        $out = fopen('php://temp', 'r+');
        fputcsv($out, $cols);
        foreach ($rows as $c) {
            // Numbers added by hand on the contact ("Add number"), with their label.
            $other = collect($c->extra_phones ?? [])->map(fn ($p) => trim(($p['number'] ?? '').(! empty($p['label']) ? " ({$p['label']})" : '')))->filter()->implode(', ');
            fputcsv($out, array_map(fn ($k) => $k === 'other_phones' ? $other : (is_array($c->$k) ? implode(', ', $c->$k) : $c->$k), $cols));
        }
        rewind($out);

        return response(stream_get_contents($out), 200, [
            'Content-Type' => 'text/csv',
            'Content-Disposition' => 'attachment; filename="contacts-'.now()->format('Y-m-d').'.csv"',
        ]);
    }

    /** Bulk actions on selected contact ids. */
    public function bulk(Request $r)
    {
        $data = $r->validate([
            'ids' => 'required|array', 'action' => 'required|in:delete,block,unblock,tag,untag,move,rescore,find_email,dnc,assign',
            'tag' => 'nullable|string', 'list_id' => 'nullable|integer', 'user_id' => 'nullable|integer',
        ]);
        if ($data['action'] === 'assign') {
            $to = ! empty($data['user_id']) ? \App\Models\User::where('active', true)->findOrFail($data['user_id'])->id : null;
            $n = Team::assign(Contact::where('workspace_id', Ws::id())->whereIn('id', $data['ids'])->pluck('id')->all(), $to);

            return ['ok' => true, 'count' => $n];
        }
        $contacts = Contact::where('workspace_id', Ws::id())->whereIn('id', $data['ids'])->get();
        $icp = IcpScorer::profile();
        foreach ($contacts as $c) {
            switch ($data['action']) {
                case 'delete': $c->delete(); break;
                case 'block': $c->update(['blocked' => true]); break;
                case 'unblock': $c->update(['blocked' => false]); break;
                case 'tag': $c->update(['tags' => array_values(array_unique(array_merge($c->tags ?? [], [$data['tag']])))]); break;
                case 'untag': $c->update(['tags' => array_values(array_diff($c->tags ?? [], [$data['tag']]))]); break;
                case 'move': $c->update(['contact_list_id' => $data['list_id']]); break;
                case 'rescore': IcpScorer::apply($c, $icp); break;
                case 'find_email': EmailFinder::find($c); break;
                case 'dnc':
                    DncEntry::firstOrCreate(['workspace_id' => Ws::id(), 'type' => $c->linkedin_url ? 'linkedin_url' : 'email', 'value' => $c->linkedin_url ?: $c->email], ['reason' => 'Added from contacts']);
                    $c->update(['blocked' => true]);
                    break;
            }
        }

        return ['ok' => true, 'count' => $contacts->count()];
    }

    /** Counts for the built-in lists in the sidebar. */
    public function listCounts(Request $r)
    {
        $acc = $r->filled('account_id') ? $r->integer('account_id') : null;
        $base = fn () => Team::contacts(Contact::where('workspace_id', Ws::id()), $r->user())->where('blocked', false)
            ->when($acc, fn ($q) => $q->where(fn ($w) => $w->where('linkedin_account_id', $acc)->orWhereHas('accountLinks', fn ($x) => $x->where('linkedin_account_id', $acc))));

        return [
            'all' => $base()->count(),
            'connections' => $acc
                ? $base()->whereHas('accountLinks', fn ($w) => $w->where('linkedin_account_id', $acc)->where('status', 'connected'))->count()
                : $base()->where(fn ($w) => $w->where('connection_status', 'connected')->orWhereHas('accountLinks', fn ($x) => $x->where('status', 'connected')))->count(),
            'none' => $base()->whereNull('contact_list_id')->count(),
            'campaigns' => static::campaignCounts(Ws::id(), $acc, Team::restricted($r->user()) ? $r->user()->id : null),
        ];
    }

    /**
     * Every campaign as a list in Contacts, counted live from its leads, so the number always
     * matches the campaign page (a person in two campaigns shows in both).
     */
    public static function campaignCounts(int $ws, ?int $account = null, ?int $member = null): array
    {
        $mine = fn ($w) => $w->where('blocked', false)->when($member, fn ($x) => $x->where('assigned_to', $member));

        return \App\Models\Campaign::where('workspace_id', $ws)->where('status', '!=', 'archived')
            ->when($account, fn ($q) => $q->where('linkedin_account_id', $account))
            ->when($member, fn ($q) => $q->whereHas('leads.contact', fn ($w) => $w->where('assigned_to', $member)))
            ->withCount(['leads' => fn ($q) => $q->whereHas('contact', $mine)])->orderByDesc('id')->get(['id', 'name', 'status'])
            ->map(fn ($c) => ['id' => $c->id, 'name' => $c->name, 'status' => $c->status, 'n' => $c->leads_count])->values()->all();
    }

    public function tags()
    {
        return Contact::where('workspace_id', Ws::id())->pluck('tags')->flatten()->filter()->unique()->sort()->values();
    }

    /* ---------- Lists ---------- */

    public function lists(Request $r)
    {
        return ContactList::where('workspace_id', Ws::id())
            ->when($r->filled('kind'), fn ($q) => $q->where('kind', $r->input('kind')))
            ->withCount('contacts')->orderBy('name')->get();
    }

    public function storeList(Request $r)
    {
        $data = $r->validate(['name' => 'required|string|max:120', 'kind' => 'nullable|in:contacts,connections']);

        return ContactList::create($data + ['workspace_id' => Ws::id()]);
    }

    public function updateList(Request $r, ContactList $list)
    {
        $list->update($r->validate(['name' => 'required|string|max:120']));

        return $list;
    }

    public function destroyList(ContactList $list)
    {
        $list->delete();

        return ['ok' => true];
    }

    /* ---------- Connections ---------- */

    public function syncConnections(Request $r)
    {
        $account = LinkedinAccount::where('workspace_id', Ws::id())->findOrFail($r->integer('account_id') ?: LinkedinAccount::where('workspace_id', Ws::id())->value('id'));
        if ($account->driver === 'browser') {
            // Real account: read your real connections from LinkedIn in the background.
            \App\Services\BackgroundTask::start($account, 'sync_connections', ['limit' => $r->integer('limit', 1000), 'workspace_id' => Ws::id()]);

            return ['synced' => 0, 'background' => true, 'simulated' => false];
        }
        $profiles = Drivers::for($account)->connections($account, $r->integer('limit', 200));
        $n = \App\Services\BackgroundTask::saveConnections($account, $profiles, Ws::id());
        $account->update(['last_synced_at' => now()]);

        return ['synced' => $n, 'simulated' => true];
    }

    public function withdraw(Request $r)
    {
        $ids = $r->validate(['ids' => 'required|array'])['ids'];
        $done = 0;
        foreach (Contact::where('workspace_id', Ws::id())->whereIn('id', $ids)->where('connection_status', 'pending')->get() as $c) {
            $account = $c->linkedinAccount ?? LinkedinAccount::where('workspace_id', Ws::id())->first();
            if (! $account) {
                continue;
            }
            $driver = Drivers::for($account);
            $res = $driver->withdraw($account, $c);
            if ($res['ok'] ?? false) {
                $c->update(['connection_status' => 'withdrawn']);
                Activity::create(['workspace_id' => $c->workspace_id, 'linkedin_account_id' => $account->id, 'contact_id' => $c->id, 'type' => 'withdraw', 'status' => $driver->mode()]);
                $done++;
            }
        }

        return ['withdrawn' => $done];
    }

    /* ---------- Do-not-contact ---------- */

    public function dnc()
    {
        return DncEntry::where('workspace_id', Ws::id())->latest()->get();
    }

    public function storeDnc(Request $r)
    {
        $data = $r->validate(['type' => 'required|in:linkedin_url,email,domain,company,keyword', 'values' => 'required|string', 'reason' => 'nullable|string']);
        $n = 0;
        foreach (preg_split('/[\n,]+/', $data['values']) as $v) {
            $v = trim($v);
            if ($v === '') {
                continue;
            }
            DncEntry::firstOrCreate(['workspace_id' => Ws::id(), 'type' => $data['type'], 'value' => $v], ['reason' => $data['reason'] ?? null]);
            $n++;
        }
        \App\Services\Dnc::flush();

        return ['added' => $n];
    }

    public function destroyDnc(DncEntry $entry)
    {
        $entry->delete();

        return ['ok' => true];
    }
}
