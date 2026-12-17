<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\PipelineBoard;
use App\Models\PipelineStage;
use App\Models\Reminder;
use App\Services\AiService;
use App\Services\Messenger;
use App\Services\ReplyHandler;
use App\Support\Team;
use App\Support\Ws;
use Illuminate\Http\Request;

/** Smart inbox, replies to approve, pipeline boards and reminders. */
class InboxController extends Controller
{
    public function index(Request $r)
    {
        $ws = Ws::id();
        $q = Team::conversations(Conversation::where('workspace_id', $ws), $r->user())->with(['contact:id,first_name,last_name,headline,company,job_title,avatar_url,icp_score,lead_status', 'lastMessage', 'campaign:id,name', 'linkedinAccount:id,name', 'stage:id,name,color', 'assignee:id,name']);

        $tab = $r->input('tab', 'linkedin');
        if ($tab === 'approve') {
            $q->whereHas('messages', fn ($m) => $m->where('status', 'pending_approval'));
        } else {
            $q->where('channel', $tab === 'email' ? 'email' : 'linkedin');
            // only conversations where someone has replied, or any message exists
            $q->whereHas('messages');
        }
        $q->where('archived', $r->boolean('archived'));
        match ($r->input('filter')) {
            'unread' => $q->where('unread', true),
            'needs_reply' => $q->where('waiting_on', 'you'),
            'waiting' => $q->where('waiting_on', 'them'),
            'replied' => $q->whereHas('messages', fn ($m) => $m->where('direction', 'in')),
            default => null,
        };
        if ($r->filled('category')) {
            $q->where('category', $r->input('category'));
        }
        if ($r->filled('campaign_id')) {
            $q->where('campaign_id', $r->integer('campaign_id'));
        }
        if ($r->filled('account_id')) {
            $q->where('linkedin_account_id', $r->integer('account_id'));
        }
        if ($r->filled('tag')) {
            $q->whereJsonContains('tags', $r->input('tag'));
        }
        if ($r->boolean('mine')) {
            $q->where('assigned_to', $r->user()->id);
        }
        if ($r->boolean('hot')) {
            $q->where('hot', true);
        }
        if ($r->filled('search')) {
            $s = '%'.strtolower($r->input('search')).'%';
            $q->where(function ($w) use ($s) {
                $w->whereHas('contact', fn ($c) => $c->whereRaw("lower(coalesce(first_name,'') || ' ' || coalesce(last_name,'') || ' ' || coalesce(company,'')) like ?", [$s]))
                    ->orWhereHas('messages', fn ($m) => $m->whereRaw('lower(body) like ?', [$s]));
            });
        }

        return $q->orderByDesc('last_message_at')->paginate(50);
    }

    public function counts(Request $r)
    {
        $ws = Ws::id();
        $u = $r->user();
        $base = fn () => Team::conversations(Conversation::where('workspace_id', $ws), $u)->where('archived', false)->whereHas('messages');

        return [
            'linkedin_unread' => $base()->where('channel', 'linkedin')->where('unread', true)->count(),
            'email_unread' => $base()->where('channel', 'email')->where('unread', true)->count(),
            'approve' => Message::where('status', 'pending_approval')->whereHas('conversation', fn ($c) => Team::conversations($c->where('workspace_id', $ws), $u))->count(),
            'needs_reply' => $base()->where('waiting_on', 'you')->count(),
        ];
    }

    public function show(Conversation $conversation)
    {
        $conversation->update(['unread' => false]);

        return $conversation->load(['contact', 'messages.sender:id,name', 'campaign:id,name', 'linkedinAccount:id,name', 'stage', 'assignee:id,name'])->toArray() + [
            'reminders' => Reminder::where('conversation_id', $conversation->id)->where('status', 'pending')->get(),
        ];
    }

    public function reply(Request $r, Conversation $conversation)
    {
        $body = $r->validate(['body' => 'required|string|max:8000'])['body'];
        $res = Messenger::send($conversation, $body, null, $r->user()->id);
        abort_unless($res['ok'], 422, $res['error'] ?? 'Send failed');
        $conversation->messages()->where('status', 'pending_approval')->update(['status' => 'rejected']);

        return $this->show($conversation->fresh());
    }

    public function approve(Request $r, Message $message)
    {
        abort_unless($message->status === 'pending_approval', 422, 'Already handled');
        $body = $r->input('body', $message->body);
        $res = Messenger::send($message->conversation, $body, $message, $r->user()->id);
        abort_unless($res['ok'], 422, $res['error'] ?? 'Send failed');

        return $this->show($message->conversation->fresh());
    }

    public function reject(Message $message)
    {
        $message->update(['status' => 'rejected']);

        return ['ok' => true];
    }

    public function regenerate(Conversation $conversation)
    {
        $kb = $conversation->linkedinAccount?->knowledgeBase;
        $history = $conversation->messages()->where('status', 'sent')->get(['direction', 'body'])->toArray();
        $last = collect($history)->where('direction', 'in')->last();
        $category = $conversation->category ?: ($last ? AiService::classify($last['body']) : 'conversation');
        $draft = AiService::draftReply($kb, $conversation->contact, $history, $category) ?? 'Thanks for your reply!';
        $conversation->messages()->where('status', 'pending_approval')->update(['status' => 'rejected']);
        Message::create(['conversation_id' => $conversation->id, 'direction' => 'out', 'body' => $draft, 'status' => 'pending_approval', 'ai_generated' => true]);

        return $this->show($conversation->fresh());
    }

    public function update(Request $r, Conversation $conversation)
    {
        $data = $r->validate([
            'tags' => 'sometimes|array', 'assigned_to' => 'nullable|integer', 'archived' => 'sometimes|boolean',
            'unread' => 'sometimes|boolean', 'pipeline_stage_id' => 'nullable|integer', 'hot' => 'sometimes|boolean',
            'category' => 'nullable|string', 'lead_status' => 'nullable|string',
        ]);
        if (Team::restricted($r->user())) {
            unset($data['assigned_to']); // only an admin hands chats to someone else
        } elseif (array_key_exists('assigned_to', $data)) {
            // Giving the chat to someone gives them the lead too, so it shows in their Contacts.
            Team::assign([$conversation->contact_id], $data['assigned_to'] ?: null);
        }
        if (array_key_exists('lead_status', $data)) {
            $conversation->contact->update(['lead_status' => $data['lead_status']]);
            unset($data['lead_status']);
        }
        $conversation->update($data);

        return $this->show($conversation->fresh());
    }

    /** Simulation helper: pretend the lead wrote this reply (used for testing the reply flow). */
    public function simulateReply(Request $r, Conversation $conversation)
    {
        $body = $r->validate(['body' => 'required|string'])['body'];
        ReplyHandler::handle($conversation->linkedinAccount, $conversation->contact, $body, $conversation->channel);

        return $this->show($conversation->fresh());
    }

    /* ---------- Pipeline ---------- */

    public function boards()
    {
        return PipelineBoard::where('workspace_id', Ws::id())->with('stages')->orderBy('id')->get();
    }

    public function storeBoard(Request $r)
    {
        $data = $r->validate(['name' => 'required|string|max:120', 'stages' => 'nullable|array']);
        $board = PipelineBoard::create(['workspace_id' => Ws::id(), 'name' => $data['name']]);
        $stages = $data['stages'] ?? [['name' => 'New', 'color' => '#0ea5e9'], ['name' => 'Contacted', 'color' => '#64748b'], ['name' => 'Replied', 'color' => '#14b8a6'], ['name' => 'Meeting', 'color' => '#8b5cf6'], ['name' => 'Won', 'color' => '#22c55e']];
        foreach ($stages as $i => $s) {
            $board->stages()->create(['name' => $s['name'], 'color' => $s['color'] ?? '#64748b', 'position' => $i]);
        }

        return $board->load('stages');
    }

    public function updateBoard(Request $r, PipelineBoard $board)
    {
        $board->update($r->validate(['name' => 'required|string|max:120']));

        return $board->load('stages');
    }

    public function destroyBoard(PipelineBoard $board)
    {
        $board->delete();

        return ['ok' => true];
    }

    public function boardView(Request $r, PipelineBoard $board)
    {
        $stageIds = $board->stages->pluck('id');
        $acc = $r->filled('account_id') ? $r->integer('account_id') : null;
        $cards = Team::conversations(Conversation::whereIn('pipeline_stage_id', $stageIds), $r->user())->where('archived', false)
            ->when($acc, fn ($q) => $q->where('linkedin_account_id', $acc))
            ->with(['contact:id,first_name,last_name,headline,company,job_title,icp_score,avatar_url,lead_status', 'lastMessage', 'campaign:id,name'])->orderByDesc('last_message_at')->get();
        $unassigned = Team::conversations(Conversation::where('workspace_id', $board->workspace_id), $r->user())->whereNull('pipeline_stage_id')->where('archived', false)
            ->when($acc, fn ($q) => $q->where('linkedin_account_id', $acc))
            ->whereHas('messages', fn ($m) => $m->where('direction', 'in'))
            ->with(['contact:id,first_name,last_name,headline,company,job_title,icp_score,avatar_url,lead_status', 'lastMessage', 'campaign:id,name'])->limit(50)->get();

        return ['board' => $board->load('stages'), 'cards' => $cards, 'unassigned' => $unassigned];
    }

    public function storeStage(Request $r, PipelineBoard $board)
    {
        $data = $r->validate(['name' => 'required|string|max:60', 'color' => 'nullable|string|max:20']);

        return $board->stages()->create($data + ['position' => (int) $board->stages()->max('position') + 1]);
    }

    public function updateStage(Request $r, PipelineStage $stage)
    {
        $stage->update($r->validate(['name' => 'sometimes|string|max:60', 'color' => 'sometimes|string|max:20', 'position' => 'sometimes|integer']));

        return $stage;
    }

    public function destroyStage(PipelineStage $stage)
    {
        $stage->delete();

        return ['ok' => true];
    }

    public function moveCard(Request $r, Conversation $conversation)
    {
        $stageId = $r->validate(['pipeline_stage_id' => 'nullable|integer'])['pipeline_stage_id'];
        $conversation->update(['pipeline_stage_id' => $stageId]);
        static::syncLeadStatus($conversation, $stageId);

        return ['ok' => true];
    }

    /** Moving to Interested, Meeting, Won or Lost also sets the contact's lead status. */
    protected static function syncLeadStatus(Conversation $conversation, ?int $stageId): void
    {
        $stage = $stageId ? PipelineStage::find($stageId) : null;
        if (! $stage) {
            return;
        }
        $n = strtolower($stage->name);
        $status = str_contains($n, 'won') ? 'won' : (str_contains($n, 'lost') ? 'lost' : (str_contains($n, 'meeting') ? 'meeting' : (str_contains($n, 'interest') ? 'interested' : null)));
        if ($status) {
            $conversation->contact->update(['lead_status' => $status]);
        }
    }

    /** Put contacts on the board by hand (before they reply). Re-uses their LinkedIn conversation when there is one. */
    public function addToPipeline(Request $r)
    {
        $d = $r->validate(['contact_ids' => 'required|array|min:1', 'contact_ids.*' => 'integer', 'pipeline_stage_id' => 'required|integer']);
        $stage = PipelineStage::whereHas('board', fn ($q) => $q->where('workspace_id', Ws::id()))->findOrFail($d['pipeline_stage_id']);
        $fallbackAccount = \App\Models\LinkedinAccount::where('workspace_id', Ws::id())->orderByRaw("status = 'connected' desc")->value('id');
        $n = 0;
        foreach (\App\Models\Contact::where('workspace_id', Ws::id())->whereIn('id', $d['contact_ids'])->with('campaignLeads')->get() as $c) {
            $conv = Conversation::where('contact_id', $c->id)->where('channel', 'linkedin')->orderByDesc('last_message_at')->first()
                ?? Conversation::create([
                    'workspace_id' => $c->workspace_id, 'contact_id' => $c->id, 'channel' => 'linkedin',
                    'linkedin_account_id' => $c->linkedin_account_id ?: $fallbackAccount,
                    'campaign_id' => $c->campaignLeads->sortByDesc('id')->first()?->campaign_id,
                    'waiting_on' => 'you', 'last_message_at' => now(),
                ]);
            $conv->update(['pipeline_stage_id' => $stage->id, 'archived' => false]);
            static::syncLeadStatus($conv, $stage->id);
            $n++;
        }

        return ['count' => $n, 'stage' => $stage->name];
    }

    /* ---------- Reminders ---------- */

    public function reminders(Request $r)
    {
        return Reminder::where('workspace_id', Ws::id())
            ->when(Team::restricted($r->user()), fn ($q) => $q->where(fn ($w) => $w->where('user_id', $r->user()->id)
                ->orWhereIn('contact_id', \App\Models\Contact::select('id')->where('assigned_to', $r->user()->id))))
            ->when($r->filled('search'), fn ($q) => $q->whereHas('contact', fn ($c) => $c->whereRaw("lower(coalesce(first_name,'') || ' ' || coalesce(last_name,'')) like ?", ['%'.strtolower($r->input('search')).'%'])))
            ->when($r->input('status', 'pending') !== 'all', fn ($q) => $q->where('status', $r->input('status', 'pending')))
            ->with(['contact:id,first_name,last_name,headline,company', 'conversation:id,channel'])
            ->orderBy('scheduled_for')->get();
    }

    public function storeReminder(Request $r)
    {
        $data = $r->validate([
            'contact_id' => 'nullable|integer', 'conversation_id' => 'nullable|integer',
            'type' => 'required|in:reminder,scheduled_message', 'details' => 'nullable|string', 'scheduled_for' => 'required|date',
        ]);
        if (! empty($data['conversation_id']) && empty($data['contact_id'])) {
            $data['contact_id'] = Conversation::find($data['conversation_id'])?->contact_id;
        }
        if (Team::restricted($r->user())) {
            $conv = ! empty($data['conversation_id']) ? Conversation::find($data['conversation_id']) : null;
            $contact = ! empty($data['contact_id']) ? \App\Models\Contact::find($data['contact_id']) : null;
            abort_unless((! $conv || Team::canSeeConversation($r->user(), $conv)) && (! $contact || Team::canSeeContact($r->user(), $contact)), 403, 'This lead is not assigned to you.');
        }
        abort_if($data['type'] === 'scheduled_message' && empty($data['conversation_id']), 422, 'Scheduled messages need a conversation');

        return Reminder::create($data + ['workspace_id' => Ws::id(), 'user_id' => $r->user()->id]);
    }

    public function updateReminder(Request $r, Reminder $reminder)
    {
        $reminder->update($r->validate(['details' => 'nullable|string', 'scheduled_for' => 'sometimes|date', 'status' => 'sometimes|in:pending,done,cancelled,sent']));

        return $reminder;
    }

    public function destroyReminder(Reminder $reminder)
    {
        $reminder->delete();

        return ['ok' => true];
    }
}
