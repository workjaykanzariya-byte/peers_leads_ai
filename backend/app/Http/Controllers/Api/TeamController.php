<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Campaign;
use App\Models\CampaignLead;
use App\Models\Contact;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\PipelineStage;
use App\Models\Reminder;
use App\Models\User;
use App\Support\Team;
use App\Support\Ws;
use Illuminate\Http\Request;

/** The owner's view of the sales team: who has which leads, and how far each one is. */
class TeamController extends Controller
{
    protected function admin(Request $r): void
    {
        abort_unless($r->user()->isAdmin(), 403, 'Only the owner or an admin can manage the sales team.');
    }

    /** Numbers for one person's leads (or the unassigned pool when $u is null). */
    public static function statsFor(?User $u, int $ws, bool $withLists = false): array
    {
        $uid = $u?->id;
        $leads = fn () => Contact::where('workspace_id', $ws)->where('blocked', false)
            ->when($uid, fn ($q) => $q->where('assigned_to', $uid), fn ($q) => $q->whereNull('assigned_to'));
        $convs = fn () => Conversation::where('workspace_id', $ws)->where('archived', false)
            ->whereIn('contact_id', $leads()->select('id'));
        $status = $leads()->selectRaw("coalesce(lead_status, 'new') s, count(*) n")->groupBy('s')->pluck('n', 's');
        $stages = PipelineStage::whereHas('board', fn ($q) => $q->where('workspace_id', $ws))->orderBy('position')->get(['id', 'name', 'color'])
            ->map(fn ($s) => ['id' => $s->id, 'name' => $s->name, 'color' => $s->color, 'n' => $convs()->where('pipeline_stage_id', $s->id)->count()])
            ->filter(fn ($s) => $s['n'] > 0)->values();
        $out = [
            'leads' => $leads()->count(),
            'invited' => $leads()->where('connection_status', 'pending')->count(),
            'connected' => $leads()->where('connection_status', 'connected')->count(),
            'replied' => $leads()->whereIn('lead_status', ['replied', 'interested', 'not_interested', 'meeting', 'won', 'lost'])->count(),
            'interested' => $leads()->whereIn('lead_status', ['interested', 'meeting', 'won'])->count(),
            'meetings' => $leads()->whereIn('lead_status', ['meeting', 'won'])->count(),
            'won' => (int) ($status['won'] ?? 0),
            'lost' => (int) ($status['lost'] ?? 0),
            'by_status' => $status,
            'chats' => $convs()->whereHas('messages')->count(),
            'needs_reply' => $convs()->where('waiting_on', 'you')->count(),
            'unread' => $convs()->where('unread', true)->count(),
            'replies_sent_7d' => $uid ? Message::where('sent_by', $uid)->where('direction', 'out')->where('sent_at', '>=', now()->subDays(7))->count() : 0,
            'replies_sent_30d' => $uid ? Message::where('sent_by', $uid)->where('direction', 'out')->where('sent_at', '>=', now()->subDays(30))->count() : 0,
            'last_reply_at' => $uid ? Message::where('sent_by', $uid)->max('sent_at') : null,
            'reminders_due' => $uid ? Reminder::where('workspace_id', $ws)->where('status', 'pending')->where('scheduled_for', '<=', now(config('app.display_timezone'))->endOfDay()->utc())
                ->where(fn ($w) => $w->where('user_id', $uid)->orWhereIn('contact_id', $leads()->select('id')))->count() : 0,
            'stages' => $stages,
            'campaigns' => Campaign::where('workspace_id', $ws)->whereHas('leads.contact', fn ($w) => $w->where('blocked', false)
                ->when($uid, fn ($q) => $q->where('assigned_to', $uid), fn ($q) => $q->whereNull('assigned_to')))
                ->get(['id', 'name', 'status', 'assigned_to'])
                ->map(fn ($c) => ['id' => $c->id, 'name' => $c->name, 'status' => $c->status, 'auto' => $uid && (int) $c->assigned_to === $uid,
                    'n' => CampaignLead::where('campaign_id', $c->id)->whereHas('contact', fn ($w) => $w->where('blocked', false)
                        ->when($uid, fn ($q) => $q->where('assigned_to', $uid), fn ($q) => $q->whereNull('assigned_to')))->count()])->values(),
        ];
        if ($withLists) {
            $out['waiting'] = $convs()->where('waiting_on', 'you')->with(['contact:id,first_name,last_name,headline,avatar_url', 'lastMessage'])
                ->orderByDesc('last_message_at')->limit(10)->get();
            $out['reminders'] = Reminder::where('workspace_id', $ws)->where('status', 'pending')
                ->where(fn ($w) => $w->where('user_id', $uid)->orWhereIn('contact_id', $leads()->select('id')))
                ->with('contact:id,first_name,last_name')->orderBy('scheduled_for')->limit(10)->get();
        }

        return $out;
    }

    /** GET /team: every member with their numbers, plus the leads nobody has yet. */
    public function index(Request $r)
    {
        $this->admin($r);
        $ws = Ws::id();
        $total = Contact::where('workspace_id', $ws)->where('blocked', false)->count();
        $members = User::whereHas('workspaces', fn ($q) => $q->where('workspaces.id', $ws))->orWhere('role', 'owner')->orderBy('id')->get()
            ->map(fn ($u) => $u->only(['id', 'name', 'first_name', 'last_name', 'email', 'phone', 'role', 'active', 'created_at']) + ['stats' => static::statsFor($u, $ws)]);

        return [
            'total_leads' => $total,
            'unassigned' => static::statsFor(null, $ws),
            'members' => $members,
            'campaigns' => Campaign::where('workspace_id', $ws)->where('status', '!=', 'archived')->orderByDesc('id')->get(['id', 'name', 'status', 'assigned_to'])
                ->map(fn ($c) => $c->only(['id', 'name', 'status', 'assigned_to']) + ['n' => $c->leads()->count(),
                    'unassigned' => $c->leads()->whereHas('contact', fn ($w) => $w->whereNull('assigned_to'))->count()]),
        ];
    }

    /** GET /team/me: a member's own numbers. */
    public function me(Request $r)
    {
        return static::statsFor($r->user(), Ws::id(), true);
    }

    /**
     * POST /team/assign: hand leads to a member (user_id null takes them back).
     * Either contact_ids, or campaign_id (all its leads; "future" also gives them every new lead it finds).
     */
    public function assign(Request $r)
    {
        $this->admin($r);
        $d = $r->validate([
            'user_id' => 'nullable|integer', 'contact_ids' => 'nullable|array', 'contact_ids.*' => 'integer',
            'campaign_id' => 'nullable|integer', 'future' => 'nullable|boolean', 'only_unassigned' => 'nullable|boolean',
        ]);
        abort_if(empty($d['contact_ids']) && empty($d['campaign_id']), 422, 'Pick leads or a campaign');
        $ws = Ws::id();
        $to = ! empty($d['user_id']) ? User::where('active', true)->whereKey($d['user_id'])
            ->where(fn ($q) => $q->where('role', 'owner')->orWhereHas('workspaces', fn ($w) => $w->where('workspaces.id', $ws)))->firstOrFail()->id : null;
        $q = Contact::where('workspace_id', $ws);
        if (! empty($d['campaign_id'])) {
            $camp = Campaign::where('workspace_id', $ws)->findOrFail($d['campaign_id']);
            $q->whereIn('id', CampaignLead::where('campaign_id', $camp->id)->select('contact_id'));
            if (array_key_exists('future', $d)) {
                $camp->update(['assigned_to' => $d['future'] ? $to : null]);
            }
        } else {
            $q->whereIn('id', $d['contact_ids']);
        }
        if (! empty($d['only_unassigned'])) {
            $q->whereNull('assigned_to');
        }

        return ['ok' => true, 'count' => Team::assign($q->pluck('id')->all(), $to)];
    }
}
