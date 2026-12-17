<?php

namespace App\Services;

use App\Models\Activity;
use App\Models\CampaignLead;
use App\Models\Contact;
use App\Models\Conversation;
use App\Models\LinkedinAccount;
use App\Models\Message;
use App\Models\PipelineStage;
use App\Models\Reminder;

/** What happens when a lead replies: stop sequences, classify, AI draft, notify. */
class ReplyHandler
{
    public static function handle(LinkedinAccount $account, Contact $contact, string $body, string $channel = 'linkedin', string $mode = 'simulated'): Conversation
    {
        $leads = CampaignLead::where('contact_id', $contact->id)->whereIn('status', ['queued', 'in_progress', 'waiting', 'completed', 'replied'])->with('campaign')->get();
        $campaignId = null;
        foreach ($leads as $lead) {
            $campaignId = $campaignId ?? $lead->campaign_id;
            if ($lead->status === 'replied') {
                continue;
            }
            if (($lead->campaign->settings['stop_on_reply'] ?? true) && $lead->status !== 'completed') {
                $lead->update(['status' => 'replied', 'replied_at' => now(), 'next_action_at' => null, 'last_event' => 'replied']);
            } elseif (! $lead->replied_at) {
                $lead->update(['replied_at' => now()]);
            }
        }

        $conv = Conversation::forContact($contact, $account, $channel, $campaignId);
        Message::create(['conversation_id' => $conv->id, 'direction' => 'in', 'body' => $body, 'status' => 'sent', 'sent_at' => now()]);

        Activity::create([
            'workspace_id' => $contact->workspace_id, 'linkedin_account_id' => $account->id, 'campaign_id' => $campaignId,
            'contact_id' => $contact->id, 'type' => 'reply', 'status' => $mode, 'body' => $body,
        ]);

        $category = AiService::classify($body);
        $conv->fill([
            'unread' => true,
            'waiting_on' => 'you',
            'last_message_at' => now(),
            'category' => $category,
            'campaign_id' => $conv->campaign_id ?? $campaignId,
            'hot' => $conv->hot || $category === 'interested',
        ]);

        $statusMap = ['interested' => 'interested', 'not_interested' => 'not_interested'];
        $contact->update(['lead_status' => $statusMap[$category] ?? ($contact->lead_status === 'interested' ? 'interested' : 'replied')]);

        // Put new conversations on the first pipeline board ("Replied"-like stage when it exists).
        if (! $conv->pipeline_stage_id) {
            $stage = PipelineStage::whereHas('board', fn ($q) => $q->where('workspace_id', $contact->workspace_id))
                ->where(fn ($q) => $q->whereRaw('lower(name) like ?', ['%repl%'])->orWhereRaw('lower(name) like ?', ['%new%']))
                ->orderBy('position')->first();
            if ($stage) {
                $conv->pipeline_stage_id = $stage->id;
            }
        }
        $conv->save();

        if ($category === 'out_of_office') {
            Reminder::create([
                'workspace_id' => $contact->workspace_id, 'contact_id' => $contact->id, 'conversation_id' => $conv->id,
                'type' => 'reminder', 'details' => 'Out of office: follow up when they are back. Reply: '.$body,
                'scheduled_for' => now()->addDays(7),
            ]);
        }

        $kb = $account->knowledgeBase;
        // A follow-up reply in a campaign conversation still counts as a campaign reply.
        $scopeOk = ! $kb || $kb->reply_scope === 'all' || $campaignId || $conv->campaign_id;
        if ($kb && $kb->reply_assistant_enabled && $scopeOk && $category !== 'out_of_office') {
            $history = $conv->messages()->whereIn('status', ['sent'])->get(['direction', 'body'])->toArray();
            $draft = AiService::draftReply($kb, $contact, $history, $category);
            if ($draft) {
                $conv->messages()->where('status', 'pending_approval')->update(['status' => 'rejected']);
                Message::create(['conversation_id' => $conv->id, 'direction' => 'out', 'body' => $draft, 'status' => 'pending_approval', 'ai_generated' => true]);
            }
        }

        Notifier::event($contact->workspace_id, $category === 'interested' ? 'lead.interested' : 'reply.received', [
            'contact' => $contact->only(['id', 'first_name', 'last_name', 'email', 'job_title', 'company', 'linkedin_url']),
            'category' => $category, 'message' => $body,
        ], ($kb?->send_to_slack ?? false) || $category === 'interested'
            ? "*{$contact->full_name}* ({$contact->job_title}, {$contact->company}) replied [{$category}]: {$body}"
            : null);

        return $conv;
    }
}
