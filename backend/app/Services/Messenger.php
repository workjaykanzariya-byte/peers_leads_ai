<?php

namespace App\Services;

use App\Models\Activity;
use App\Models\Conversation;
use App\Models\Message;
use App\Services\Drivers\Drivers;

/** Sends a manual reply (or an approved AI draft) in a conversation. */
class Messenger
{
    public static function send(Conversation $conv, string $body, ?Message $draft = null, ?int $userId = null): array
    {
        $contact = $conv->contact;
        $account = $conv->linkedinAccount;
        if (! $account) {
            return ['ok' => false, 'error' => 'No LinkedIn account on this conversation'];
        }
        if ($conv->channel === 'email') {
            $mailbox = $conv->campaign?->emailAccount ?? \App\Models\EmailAccount::where('workspace_id', $conv->workspace_id)->first();
            if (! $mailbox || ! $contact->email) {
                return ['ok' => false, 'error' => 'No mailbox or email address'];
            }
            $r = EmailSender::send($mailbox, $contact->email, 'Re: '.($conv->messages()->whereNotNull('subject')->value('subject') ?? 'our conversation'), $body);
            $mode = $r['mode'] ?? 'failed';
        } else {
            $driver = Drivers::for($account);
            if ($contact->connection_status !== 'connected' && ! $contact->is_open_profile) {
                // LinkedIn only allows messages to connections (or Open Profiles via InMail)
                if ($driver->mode() === 'done') {
                    return ['ok' => false, 'error' => 'You can only message 1st-degree connections'];
                }
            }
            $r = $driver->message($account, $contact, $body);
            $mode = $driver->mode();
            if ($mode === 'simulated') {
                unset($r['meta']);
                // simulated follow-up replies after a manual answer
                $sim = (new \App\Services\Drivers\SimulatedDriver())->message($account, $contact, $body);
                $r['meta'] = $sim['meta'] ?? [];
            }
        }
        if (! ($r['ok'] ?? false)) {
            return ['ok' => false, 'error' => $r['error'] ?? 'Send failed'];
        }
        if ($draft) {
            $draft->update(['body' => $body, 'status' => 'sent', 'sent_at' => now(), 'approved_by' => $userId, 'sent_by' => $userId]);
            $msg = $draft;
        } else {
            $msg = Message::create(['conversation_id' => $conv->id, 'direction' => 'out', 'body' => $body, 'status' => 'sent', 'sent_at' => now(), 'sent_by' => $userId]);
        }
        Activity::create([
            'workspace_id' => $conv->workspace_id, 'linkedin_account_id' => $account->id, 'campaign_id' => $conv->campaign_id,
            'contact_id' => $contact->id, 'type' => $conv->channel === 'email' ? 'email' : 'message', 'status' => $mode, 'body' => $body,
            'meta' => array_merge($r['meta'] ?? [], ['manual' => true]),
        ]);
        $conv->update(['waiting_on' => 'them', 'unread' => false, 'last_message_at' => now()]);

        return ['ok' => true, 'message' => $msg];
    }
}
