<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\AppSetting;
use App\Models\Campaign;
use App\Models\Contact;
use App\Models\Conversation;
use App\Models\Integration;
use App\Models\LinkedinAccount;
use App\Models\Message;
use App\Models\Reminder;
use App\Models\User;
use App\Models\Workspace;
use App\Services\AiService;
use App\Services\CampaignEngine;
use App\Services\Drivers\Drivers;
use App\Services\HubspotSync;
use App\Services\IcpScorer;
use App\Services\Limits;
use App\Services\Seeder;
use App\Support\Ws;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

/** Dashboard, settings, safety, team, workspaces, integrations and the engine. */
class AdminController extends Controller
{
    protected function admin(Request $r): void
    {
        abort_unless($r->user()->isAdmin(), 403, 'Only owners and admins can do this.');
    }

    public function dashboard(Request $r)
    {
        $ws = Ws::id();
        if (\App\Support\Team::restricted($r->user())) {
            return ['member' => true] + TeamController::statsFor($r->user(), $ws, true);
        }
        $accounts = LinkedinAccount::where('workspace_id', $ws)->get();
        $acts = Activity::where('workspace_id', $ws)->whereIn('status', ['done', 'simulated'])->where('created_at', '>=', now(config('app.display_timezone'))->subDays(29)->startOfDay()->utc());
        $totals = (clone $acts)->selectRaw('type, count(*) n')->groupBy('type')->pluck('n', 'type');
        $chart = (clone $acts)->where('created_at', '>=', now(config('app.display_timezone'))->subDays(13)->startOfDay()->utc())
            ->selectRaw("to_char((created_at at time zone 'UTC') at time zone '".config('app.display_timezone')."', 'YYYY-MM-DD') d, type, count(*) n")->groupBy('d', 'type')->get();
        $invites = (int) ($totals['invite'] ?? 0);
        $accepted = (int) ($totals['accepted'] ?? 0);
        $messages = (int) (($totals['message'] ?? 0) + ($totals['inmail'] ?? 0));
        $replies = (int) ($totals['reply'] ?? 0);

        return [
            'getting_started' => [
                'linkedin' => $accounts->where('status', 'connected')->isNotEmpty(),
                'leads' => Contact::where('workspace_id', $ws)->exists(),
                'campaign' => Campaign::where('workspace_id', $ws)->whereIn('status', ['running', 'completed', 'paused'])->exists(),
            ],
            'kpis' => [
                'invites' => $invites, 'accepted' => $accepted,
                'acceptance_rate' => $invites ? round($accepted / $invites * 100, 1) : 0,
                'messages' => $messages, 'replies' => $replies,
                'reply_rate' => ($messages + $accepted) ? round($replies / max(1, max($messages, $accepted)) * 100, 1) : 0,
                'interested' => Contact::where('workspace_id', $ws)->whereIn('lead_status', ['interested', 'meeting', 'won'])->count(),
                'meetings' => Contact::where('workspace_id', $ws)->whereIn('lead_status', ['meeting', 'won'])->count(),
                'contacts' => Contact::where('workspace_id', $ws)->count(),
                'connections' => Contact::where('workspace_id', $ws)->where('connection_status', 'connected')->count(),
                'running_campaigns' => Campaign::where('workspace_id', $ws)->where('status', 'running')->count(),
                'to_approve' => Message::where('status', 'pending_approval')->whereHas('conversation', fn ($q) => $q->where('workspace_id', $ws))->count(),
                'needs_reply' => Conversation::where('workspace_id', $ws)->where('waiting_on', 'you')->where('archived', false)->count(),
                'reminders_due' => Reminder::where('workspace_id', $ws)->where('status', 'pending')->where('scheduled_for', '<=', now(config('app.display_timezone'))->endOfDay()->utc())->count(),
            ],
            'funnel' => [
                ['label' => 'Contacts', 'value' => Contact::where('workspace_id', $ws)->count()],
                ['label' => 'Invited', 'value' => Contact::where('workspace_id', $ws)->whereNotNull('invited_at')->count()],
                ['label' => 'Connected', 'value' => Contact::where('workspace_id', $ws)->where('connection_status', 'connected')->count()],
                ['label' => 'Replied', 'value' => Contact::where('workspace_id', $ws)->whereIn('lead_status', ['replied', 'interested', 'not_interested', 'meeting', 'won', 'lost'])->count()],
                ['label' => 'Interested', 'value' => Contact::where('workspace_id', $ws)->whereIn('lead_status', ['interested', 'meeting', 'won'])->count()],
            ],
            'chart' => $chart,
            'accounts' => $accounts->map(fn ($a) => ['id' => $a->id, 'name' => $a->name, 'headline' => $a->headline, 'status' => $a->status, 'driver' => $a->driver, 'avatar_url' => $a->avatar_url, 'usage' => Limits::usage($a), 'in_working_hours' => Limits::inWorkingHours($a)]),
            'safety' => $this->safetyState(),
            'recent' => Activity::where('workspace_id', $ws)->with(['contact:id,first_name,last_name', 'campaign:id,name'])->latest()->limit(12)->get(),
        ];
    }

    protected function safetyState(): array
    {
        return [
            'live_mode' => Drivers::liveMode(),
            'global_pause' => (bool) AppSetting::get('safety.global_pause', false),
            'fast_mode' => (bool) AppSetting::get('engine.fast_mode', true),
            'ignore_hours' => (bool) AppSetting::get('engine.ignore_hours', false),
            'live_confirmed_by' => AppSetting::get('safety.live_confirmed_by'),
            'last_tick' => AppSetting::get('engine.last_tick'),
        ];
    }

    public function settings()
    {
        return [
            'company' => ['name' => AppSetting::get('company.name', 'Peers Global')],
            'icp' => IcpScorer::profile(),
            'ai' => AiService::config(),
            'ai_status' => AiService::status(),
            'safety' => $this->safetyState(),
            'engine' => [
                'sim_accept_rate' => (float) AppSetting::get('engine.sim_accept_rate', 0.45),
                'sim_reply_rate' => (float) AppSetting::get('engine.sim_reply_rate', 0.35),
            ],
            'limits_defaults' => Limits::DEFAULTS,
            'limits_max' => Limits::MAX,
        ];
    }

    public function saveSettings(Request $r)
    {
        $this->admin($r);
        $data = $r->validate([
            'company' => 'sometimes|array', 'icp' => 'sometimes|array', 'ai' => 'sometimes|array', 'engine' => 'sometimes|array',
        ]);
        if (isset($data['company']['name'])) {
            AppSetting::put('company.name', $data['company']['name']);
        }
        if (isset($data['icp'])) {
            AppSetting::put('icp.profile', array_intersect_key($data['icp'], IcpScorer::defaults()));
        }
        if (isset($data['ai'])) {
            AppSetting::put('ai.config', array_merge(AiService::config(), array_intersect_key($data['ai'], array_flip(['enabled', 'url', 'model']))));
        }
        if (isset($data['engine'])) {
            foreach (['sim_accept_rate', 'sim_reply_rate'] as $k) {
                if (isset($data['engine'][$k])) {
                    AppSetting::put('engine.'.$k, max(0, min(1, (float) $data['engine'][$k])));
                }
            }
        }

        return $this->settings();
    }

    /** Safety switches. Turning Live mode on needs the typed confirmation phrase. */
    public function safety(Request $r)
    {
        $data = $r->validate([
            'live_mode' => 'sometimes|boolean', 'confirm' => 'nullable|string',
            'global_pause' => 'sometimes|boolean', 'fast_mode' => 'sometimes|boolean', 'ignore_hours' => 'sometimes|boolean',
        ]);
        if (array_key_exists('live_mode', $data)) {
            abort_unless($r->user()->role === 'owner', 403, 'Only the owner can switch Live mode.');
            if ($data['live_mode']) {
                abort_unless(trim((string) ($data['confirm'] ?? '')) === 'SEND FOR REAL', 422, 'Type SEND FOR REAL to confirm.');
                AppSetting::put('safety.live_confirmed_by', ['user' => $r->user()->name, 'at' => now()->toIso8601String()]);
                AppSetting::put('engine.fast_mode', false);
                AppSetting::put('engine.ignore_hours', false);
            }
            AppSetting::put('safety.live_mode', (bool) $data['live_mode']);
        }
        foreach (['global_pause' => 'safety.global_pause', 'fast_mode' => 'engine.fast_mode', 'ignore_hours' => 'engine.ignore_hours'] as $k => $key) {
            if (array_key_exists($k, $data)) {
                $this->admin($r);
                if ($data[$k] && in_array($k, ['fast_mode', 'ignore_hours']) && Drivers::liveMode()) {
                    abort(422, 'Fast mode and ignoring working hours are only for Simulation mode.');
                }
                AppSetting::put($key, (bool) $data[$k]);
            }
        }

        return $this->safetyState();
    }

    /** Run the engine now (same as the every-minute scheduler, ignores the gap timer). */
    public function runEngine(Request $r)
    {
        $engine = new CampaignEngine();
        $passes = max(1, min(10, $r->integer('passes', 1)));
        for ($i = 0; $i < $passes; $i++) {
            $engine->tick(true, Drivers::liveMode() ? 1 : 25);
        }
        AppSetting::put('engine.last_tick', now()->toIso8601String());

        return ['log' => $engine->getLog()];
    }

    /* ---------- Team & workspaces ---------- */

    public function users(Request $r)
    {
        return User::with('workspaces:id,name')->orderBy('id')->get();
    }

    public function storeUser(Request $r)
    {
        $this->admin($r);
        $data = $r->validate([
            'first_name' => 'required|string', 'last_name' => 'nullable|string', 'email' => 'required|email|unique:users,email',
            'role' => 'required|in:admin,member', 'workspace_ids' => 'nullable|array',
            'phone' => 'nullable|string|max:40', 'password' => 'nullable|string|min:8|max:100',
        ]);
        // The admin may choose the password; otherwise one is made and shown once. Stored hashed either way.
        $chosen = ! empty($data['password']);
        $password = $chosen ? $data['password'] : Str::password(14, symbols: false);
        $u = User::create([
            'first_name' => $data['first_name'], 'last_name' => $data['last_name'] ?? null,
            'name' => trim($data['first_name'].' '.($data['last_name'] ?? '')), 'email' => strtolower($data['email']),
            'role' => $data['role'], 'password' => $password, 'phone' => $data['phone'] ?? null,
        ]);
        $u->workspaces()->sync($data['workspace_ids'] ?? [Ws::id()]);

        return ['user' => $u->load('workspaces:id,name'), 'temporary_password' => $chosen ? null : $password];
    }

    public function updateUser(Request $r, User $user)
    {
        $this->admin($r);
        abort_if($user->role === 'owner' && $r->input('role') && $r->input('role') !== 'owner', 422, 'The owner role cannot be changed here.');
        $data = $r->validate(['role' => 'sometimes|in:admin,member', 'active' => 'sometimes|boolean', 'workspace_ids' => 'sometimes|array',
            'phone' => 'sometimes|nullable|string|max:40', 'password' => 'sometimes|string|min:8|max:100',
            'first_name' => 'sometimes|string|max:80', 'last_name' => 'sometimes|nullable|string|max:80', 'email' => 'sometimes|email|unique:users,email,'.$user->id]);
        if (isset($data['first_name']) || array_key_exists('last_name', $data)) {
            $data['name'] = trim(($data['first_name'] ?? $user->first_name).' '.($data['last_name'] ?? $user->last_name));
        }
        if (isset($data['password'])) {
            $user->tokens()->delete(); // a new password signs them out everywhere
        }
        if (isset($data['workspace_ids'])) {
            $user->workspaces()->sync($data['workspace_ids']);
            unset($data['workspace_ids']);
        }
        if ($user->role !== 'owner') {
            $user->update($data);
        }

        return $user->load('workspaces:id,name');
    }

    public function destroyUser(Request $r, User $user)
    {
        $this->admin($r);
        abort_if($user->role === 'owner', 422, 'The owner cannot be removed.');
        $user->delete();

        return ['ok' => true];
    }

    public function workspaces()
    {
        return Workspace::withCount(['users' => fn ($q) => $q])->orderBy('id')->get()->map(fn ($w) => $w->toArray() + [
            'linkedin_accounts' => LinkedinAccount::where('workspace_id', $w->id)->count(),
            'campaigns' => Campaign::where('workspace_id', $w->id)->count(),
            'contacts' => Contact::where('workspace_id', $w->id)->count(),
        ]);
    }

    public function storeWorkspace(Request $r)
    {
        $this->admin($r);
        $w = Workspace::create($r->validate(['name' => 'required|string|max:120', 'description' => 'nullable|string']));
        $r->user()->workspaces()->syncWithoutDetaching([$w->id]);
        Seeder::baseline($w);

        return $w;
    }

    public function updateWorkspace(Request $r, Workspace $workspace)
    {
        $this->admin($r);
        $workspace->update($r->validate(['name' => 'required|string|max:120', 'description' => 'nullable|string']));

        return $workspace;
    }

    public function destroyWorkspace(Request $r, Workspace $workspace)
    {
        $this->admin($r);
        abort_if(Workspace::count() <= 1, 422, 'You need at least one workspace.');
        $workspace->delete();

        return ['ok' => true];
    }

    /* ---------- Integrations ---------- */

    public function integrations()
    {
        return Integration::where('workspace_id', Ws::id())->get()->map(fn ($i) => $i->toArray() + [
            'configured_keys' => array_keys($i->config ?? []),
            'summary' => collect($i->config ?? [])->map(fn ($v, $k) => in_array($k, ['token', 'api_key', 'secret', 'webhook_url']) ? '••••'.substr((string) $v, -4) : $v),
        ]);
    }

    public function saveIntegration(Request $r)
    {
        $this->admin($r);
        $data = $r->validate(['provider' => 'required|in:hubspot,zoho,slack,webhook', 'config' => 'required|array', 'enabled' => 'sometimes|boolean']);
        $i = Integration::firstOrNew(['workspace_id' => Ws::id(), 'provider' => $data['provider']]);
        $i->config = array_merge($i->config ?? [], array_filter($data['config'], fn ($v) => $v !== null && $v !== ''));
        $i->enabled = $data['enabled'] ?? true;
        $i->save();

        return ['ok' => true];
    }

    public function testIntegration(Request $r, string $provider)
    {
        $i = Integration::where('workspace_id', Ws::id())->where('provider', $provider)->firstOrFail();
        $cfg = $i->config ?? [];
        try {
            $ok = match ($provider) {
                'slack' => Http::timeout(8)->post($cfg['webhook_url'] ?? '', ['text' => 'Peers Leads is connected to this Slack channel.'])->successful(),
                'webhook' => Http::timeout(8)->post($cfg['url'] ?? '', ['event' => 'test', 'data' => ['message' => 'Peers Leads test']])->successful(),
                'hubspot' => HubspotSync::test($cfg['token'] ?? ''),
                default => false,
            };
        } catch (\Throwable $e) {
            $ok = false;
        }
        $i->update(['last_synced_at' => $ok ? now() : $i->last_synced_at]);

        return ['ok' => $ok];
    }

    public function deleteIntegration(Request $r, string $provider)
    {
        $this->admin($r);
        Integration::where('workspace_id', Ws::id())->where('provider', $provider)->delete();

        return ['ok' => true];
    }

    /** Re-score every contact with the current ICP profile. */
    public function rescoreAll()
    {
        $icp = IcpScorer::profile();
        $n = 0;
        Contact::where('workspace_id', Ws::id())->chunkById(200, function ($cs) use ($icp, &$n) {
            foreach ($cs as $c) {
                IcpScorer::apply($c, $icp);
                $n++;
            }
        });

        return ['rescored' => $n];
    }
}
