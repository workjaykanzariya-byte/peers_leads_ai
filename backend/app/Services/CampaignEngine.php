<?php

namespace App\Services;

use App\Models\Activity;
use App\Models\AppSetting;
use App\Models\Campaign;
use App\Models\CampaignLead;
use App\Models\Contact;
use App\Models\Conversation;
use App\Models\LinkedinAccount;
use App\Models\Message;
use App\Services\Drivers\Drivers;
use App\Services\Drivers\LinkedinDriver;
use Illuminate\Support\Facades\Cache;

/**
 * Runs campaign sequences. Called every minute by `leads:tick`.
 *
 * Step graph (campaign.steps): a list of steps. An "invite" step may carry
 * "accepted" and "not_accepted" branches. Paths look like "1" or "1.accepted.0".
 */
class CampaignEngine
{
    public const ACTION_LIMIT_KEY = [
        'visit' => 'visit', 'follow' => 'follow', 'like' => 'like', 'invite' => 'invite',
        'message' => 'message', 'inmail' => 'inmail',
    ];

    protected array $log = [];

    public static function fast(): bool
    {
        return (bool) AppSetting::get('engine.fast_mode', true) && ! Drivers::liveMode();
    }

    /** Seconds for a {value, unit} delay. Fast (simulation) mode turns 1 day into 15 seconds. */
    public static function delaySeconds(?array $delay): int
    {
        if (! $delay) {
            return 0;
        }
        $v = (float) ($delay['value'] ?? 0);
        $mult = ['minutes' => 60, 'hours' => 3600, 'days' => 86400][$delay['unit'] ?? 'days'] ?? 86400;
        $secs = (int) round($v * $mult);

        return static::fast() ? (int) ceil($secs / 5760) : $secs; // fast: 1 day = 15 seconds
    }

    public static function getStep(array $steps, ?string $path): ?array
    {
        if ($path === null || $path === '') {
            return null;
        }
        $parts = explode('.', $path);
        $list = $steps;
        $step = null;
        while ($parts) {
            $idx = (int) array_shift($parts);
            $step = $list[$idx] ?? null;
            if (! $step) {
                return null;
            }
            if ($parts) {
                $branch = array_shift($parts);
                $list = $step[$branch] ?? [];
            }
        }

        return $step;
    }

    /** The path after $path, or null when the sequence is finished. */
    public static function nextPath(array $steps, string $path): ?string
    {
        $parts = explode('.', $path);
        $last = (int) array_pop($parts);
        $candidate = implode('.', array_merge($parts, [(string) ($last + 1)]));
        if (static::getStep($steps, $candidate)) {
            return $candidate;
        }

        return null; // end of a branch = sequence complete
    }

    public static function branchPath(array $steps, string $invitePath, string $branch): ?string
    {
        $step = static::getStep($steps, $invitePath);
        if (! empty($step[$branch])) {
            return $invitePath.'.'.$branch.'.0';
        }

        return static::nextPath($steps, $invitePath);
    }

    public function log(string $msg): void
    {
        $this->log[] = $msg;
    }

    public function getLog(): array
    {
        return $this->log;
    }

    /** One scheduler pass over every LinkedIn account. */
    public function tick(bool $force = false, int $maxActionsPerAccount = 0): array
    {
        if (AppSetting::get('safety.global_pause', false)) {
            $this->log('Global pause is on: no actions.');

            return $this->log;
        }
        $this->processReminders();
        foreach (LinkedinAccount::all() as $account) {
            $this->tickAccount($account, $force, $maxActionsPerAccount);
        }
        $this->completeFinishedCampaigns();

        return $this->log;
    }

    /** Minutes left in the quiet period after a fresh sign-in (0 when none). */
    public static function cooling(LinkedinAccount $account): int
    {
        $at = (int) Cache::get('account:'.$account->id.':signed_in_at', 0);

        return $at ? max(0, (int) ceil(($at + 3 * 60 - time()) / 60)) : 0;
    }

    public function tickAccount(LinkedinAccount $account, bool $force = false, int $max = 0): void
    {
        $driver = Drivers::for($account);

        // Just signed in: let the new session settle before doing anything on LinkedIn.
        if ($driver instanceof \App\Services\Drivers\BrowserDriver && ($left = static::cooling($account)) > 0) {
            $this->log("Account {$account->id}: just signed in, waiting {$left} more minutes before any LinkedIn activity.");

            return;
        }
        // Connections are read only when someone clicks "Sync connections" (never automatically).

        // 1. Pick up acceptances and replies. A real browser checks LinkedIn at most every
        //    15 minutes, and only when something is waiting for an answer.
        $pollOk = true;
        if ($driver instanceof \App\Services\Drivers\BrowserDriver) {
            // Keep checking while anyone could still answer: a running campaign, a pending invite,
            // or anyone we contacted in the last 60 days (also from paused or finished campaigns).
            $busy = Campaign::where('linkedin_account_id', $account->id)->where('status', 'running')->exists()
                || Contact::where('linkedin_account_id', $account->id)->where('connection_status', 'pending')->exists()
                || Contact::where('linkedin_account_id', $account->id)->where('last_contacted_at', '>=', now()->subDays(60))->exists();
            $pollOk = $busy && (! $account->last_synced_at || $account->last_synced_at->lt(now()->subMinutes(15)));
        }
        if ($pollOk && in_array($account->status, ['connected', 'paused'])) {
            foreach ($driver->poll($account) as $ev) {
                $contact = Contact::find($ev['contact_id']);
                if (! $contact) {
                    continue;
                }
                if ($ev['type'] === 'accepted') {
                    $this->handleAccepted($account, $contact);
                } elseif ($ev['type'] === 'reply') {
                    ReplyHandler::handle($account, $contact, $ev['body'], 'linkedin', $driver->mode());
                }
            }
        }

        if ($account->status !== 'connected') {
            return;
        }
        if (! $force && ! Limits::inWorkingHours($account)) {
            return;
        }

        $limits = Limits::forAccount($account);
        $fast = static::fast();

        // 2. Campaigns that find their own leads: search LinkedIn when the queue runs low.
        foreach (Campaign::where('status', 'running')->where('linkedin_account_id', $account->id)->get() as $c) {
            if (LeadFinder::due($c, $fast)) {
                $this->log(LeadFinder::run($c, $account));
            }
        }
        // Real LinkedIn: one action, then a human-like pause (no daily cap, just pacing).
        $real = $driver instanceof \App\Services\Drivers\BrowserDriver;
        $max = $max ?: ($real ? 1 : 25); // actions per pass; the next minute's pass carries on
        $gapKey = "account:{$account->id}:next_free_at";
        if (! $force && Cache::get($gapKey, 0) > time()) {
            return;
        }

        $leads = CampaignLead::query()
            ->whereIn('status', ['queued', 'in_progress', 'waiting'])
            ->where(fn ($q) => $q->whereNull('next_action_at')->orWhere('next_action_at', '<=', now()))
            ->whereHas('campaign', fn ($q) => $q->where('status', 'running')->where('linkedin_account_id', $account->id))
            ->with(['campaign', 'contact'])
            // People already part-way through go first, so a step like "message" isn't stuck behind
            // everyone else's first visit.
            ->orderByRaw("case when status in ('in_progress', 'waiting') then 0 else 1 end")
            ->orderByRaw('next_action_at asc nulls first')
            ->limit(200)
            ->get();

        $done = 0;
        $exhausted = [];
        foreach ($leads as $lead) {
            if ($done >= $max) {
                break;
            }
            // Campaign-level schedule narrows the account's working hours.
            if (! $force && ! Limits::inCampaignSchedule($account, $lead->campaign->schedule ?? null)) {
                continue;
            }
            $acted = $this->advance($lead, $account, $driver, $exhausted);
            if ($acted) {
                $done++;
            }
            if ($account->status !== 'connected') {
                break; // signed out mid-pass: leave everyone else where they are
            }
        }
        if ($done > 0 && ($limits['max_gap_seconds'] > 0 || $real)) {
            $gap = $limits['max_gap_seconds'] > 0 ? random_int($limits['min_gap_seconds'], $limits['max_gap_seconds']) : random_int(45, 120);
            // On the day of a fresh sign-in, go at half speed.
            $signedIn = (int) Cache::get('account:'.$account->id.':signed_in_at', 0);
            $tz = config('app.display_timezone');
            if ($signedIn && \Carbon\Carbon::createFromTimestamp($signedIn, $tz)->isSameDay(now($tz))) {
                $gap *= 2;
            }
            Cache::put($gapKey, time() + $gap, 3600);
        }
    }

    /** Move one lead forward. Returns true when a LinkedIn action was performed. */
    public function advance(CampaignLead $lead, LinkedinAccount $account, LinkedinDriver $driver, array &$exhausted): bool
    {
        $campaign = $lead->campaign;
        $contact = $lead->contact;
        $steps = $campaign->steps ?? [];
        $settings = $campaign->settings ?? [];

        if (! $contact || $contact->blocked || Dnc::blocks($contact)) {
            $this->finish($lead, 'skipped', 'Blocked or on do-not-contact list');

            return false;
        }

        // Waiting for an invitation to be accepted: timed out → not_accepted branch.
        if ($lead->status === 'waiting') {
            if ($contact->connection_status === 'connected') {
                $this->handleAccepted($account, $contact);

                return false;
            }
            $path = static::branchPath($steps, $lead->current_step, 'not_accepted');
            $lead->last_event = 'not_accepted';

            return $this->moveTo($lead, $steps, $path, true);
        }

        if ($lead->status === 'queued') {
            if (! empty($settings['skip_already_contacted']) && $this->contactedElsewhere($lead)) {
                $this->finish($lead, 'skipped', 'Already in another campaign');

                return false;
            }
            if ($campaign->min_icp_score && ($contact->icp_score ?? 0) < $campaign->min_icp_score) {
                $this->finish($lead, 'skipped', 'ICP score below '.$campaign->min_icp_score);

                return false;
            }
            $lead->status = 'in_progress';
            $lead->current_step = '0';
            if (! static::getStep($steps, '0')) {
                $this->finish($lead, 'completed');

                return false;
            }
        }

        $step = static::getStep($steps, $lead->current_step);
        if (! $step) {
            $this->finish($lead, 'completed');

            return false;
        }

        $type = $step['type'];
        $limitKey = self::ACTION_LIMIT_KEY[$type] ?? null;
        if ($limitKey && (isset($exhausted[$limitKey]) || Limits::remaining($account, $limitKey) <= 0)) {
            $exhausted[$limitKey] = true;
            $lead->save();

            return false; // try again later (tomorrow or next window)
        }

        $result = $this->execute($type, $step, $lead, $campaign, $contact, $account, $driver);

        if (($result['state'] ?? null) === 'wait_accept') {
            return true;
        }
        if (($result['state'] ?? null) === 'retry') {
            $lead->next_action_at = now()->addMinute();
            $lead->save();

            return false;
        }
        if (($result['state'] ?? null) === 'retry_later') {
            $lead->next_action_at = now()->addMinutes(30);
            $lead->save();

            return false;
        }
        if (($result['state'] ?? null) === 'jump') {
            return $this->moveTo($lead, $steps, $result['path'], false) || ($result['acted'] ?? false);
        }

        $next = static::nextPath($steps, $lead->current_step);
        $this->moveTo($lead, $steps, $next, false);

        return (bool) ($result['acted'] ?? false);
    }

    protected function moveTo(CampaignLead $lead, array $steps, ?string $path, bool $returnValue): bool
    {
        if ($path === null) {
            $this->finish($lead, 'completed');

            return $returnValue;
        }
        $step = static::getStep($steps, $path);
        $lead->status = 'in_progress';
        $lead->current_step = $path;
        $lead->next_action_at = now()->addSeconds(static::delaySeconds($step['delay'] ?? null));
        $lead->save();

        return $returnValue;
    }

    protected function finish(CampaignLead $lead, string $status, ?string $reason = null): void
    {
        $lead->status = $status;
        $lead->skip_reason = $reason;
        $lead->completed_at = now();
        $lead->next_action_at = null;
        $lead->save();
    }

    protected function contactedElsewhere(CampaignLead $lead): bool
    {
        return CampaignLead::where('contact_id', $lead->contact_id)
            ->where('campaign_id', '!=', $lead->campaign_id)
            ->whereIn('status', ['in_progress', 'waiting', 'replied', 'completed'])
            ->exists();
    }

    protected function pickText(array $step, CampaignLead $lead, string $field = 'body'): array
    {
        $variants = array_values(array_filter($step['variants'] ?? [], fn ($v) => trim((string) $v) !== ''));
        $base = $step[$field] ?? '';
        if ($variants) {
            $all = array_merge([$base], $variants);
            $i = $lead->id % count($all);

            return [$all[$i], chr(65 + $i)];
        }

        return [$base, 'A'];
    }

    protected function record(string $type, string $mode, CampaignLead $lead, LinkedinAccount $account, ?string $body = null, array $meta = []): Activity
    {
        return Activity::create([
            'workspace_id' => $lead->campaign->workspace_id,
            'linkedin_account_id' => $account->id,
            'campaign_id' => $lead->campaign_id,
            'campaign_lead_id' => $lead->id,
            'contact_id' => $lead->contact_id,
            'type' => $type,
            'status' => $mode,
            'body' => $body,
            'meta' => $meta,
        ]);
    }

    protected function execute(string $type, array $step, CampaignLead $lead, Campaign $campaign, Contact $contact, LinkedinAccount $account, LinkedinDriver $driver): array
    {
        $kb = $account->knowledgeBase;
        $fail = function (string $err) use ($type, $lead, $account) {
            if (str_starts_with($err, 'busy')) {
                // The account's browser is doing something else (search, sync): try this step again shortly.
                return ['acted' => false, 'state' => 'retry'];
            }
            if ($type === 'like' && str_starts_with($err, 'No recent post')) {
                $this->record($type, 'skipped', $lead, $account, null, ['error' => 'No recent post to like, step skipped']);

                return ['acted' => false];
            }
            $this->record($type, 'failed', $lead, $account, null, ['error' => mb_substr(preg_replace('/\e\[[0-9;]*m/', '', $err), 0, 300)]);
            $this->log("Lead {$lead->id}: $type failed: $err");
            // A message that hit a LinkedIn hiccup (chat window slow, button missing, timeout)
            // is tried again later, up to 3 times, instead of being skipped for good.
            $final = preg_match('/^(signed_out|needs_premium|no_credits|no_message_button)/', $err);
            if (in_array($type, ['message', 'inmail', 'invite']) && ! $final && ! preg_match('/invitation limit/i', $err)) {
                $tries = Activity::where('campaign_lead_id', $lead->id)->where('type', $type)->where('status', 'failed')
                    ->where('created_at', '>=', now()->subDays(3))->count();
                if ($tries < 3) {
                    return ['acted' => false, 'state' => 'retry_later'];
                }
            }
            if (str_starts_with($err, 'signed_out')) {
                // The LinkedIn session ended: stop this account until the person signs in again,
                // and keep this lead on the same step so nothing is skipped.
                $account->update(['status' => 'signed_out']);

                return ['acted' => false, 'state' => 'retry'];
            }

            return ['acted' => false];
        };

        switch ($type) {
            case 'visit':
            case 'follow':
            case 'like':
                $r = $driver->$type($account, $contact);
                if (! ($r['ok'] ?? false)) {
                    return $fail($r['error'] ?? 'failed');
                }
                $this->record($type, $driver->mode(), $lead, $account);
                $this->log("Lead {$lead->id}: $type {$contact->full_name}");

                return ['acted' => true];

            case 'invite':
                if ($contact->connection_status === 'connected') {
                    $this->log("Lead {$lead->id}: already connected, going to accepted branch");

                    return ['state' => 'jump', 'path' => static::branchPath($campaign->steps, $lead->current_step, 'accepted'), 'acted' => false];
                }
                if ($contact->connection_status === 'pending') {
                    $lead->status = 'waiting';
                    $lead->last_event = 'awaiting_accept';
                    $lead->next_action_at = now()->addSeconds(static::delaySeconds(['value' => $step['accept_wait_days'] ?? 14, 'unit' => 'days']));
                    $lead->save();

                    return ['state' => 'wait_accept'];
                }
                [$text, $variant] = $this->pickText($step, $lead, 'note');
                $note = ! empty($step['ai']) ? AiService::writeMessage($kb, $contact, 'invite', $step['ai_instructions'] ?? null) : Personalizer::render($text, $contact, $account);
                $note = $note ? mb_substr($note, 0, 300) : null;
                $r = $driver->invite($account, $contact, $note ?: null);
                if (! ($r['ok'] ?? false)) {
                    return $fail($r['error'] ?? 'failed');
                }
                $this->record('invite', $driver->mode(), $lead, $account, $note, array_merge($r['meta'] ?? [], ['variant' => $variant]));
                $contact->update(['connection_status' => 'pending', 'invited_at' => now(), 'linkedin_account_id' => $account->id, 'last_contacted_at' => now(), 'lead_status' => $contact->lead_status === 'new' ? 'contacted' : $contact->lead_status]);
                $contact->linkAccount($account->id, 'pending');
                $lead->status = 'waiting';
                $lead->variant = $variant;
                $lead->invited_at = now();
                $lead->last_event = 'awaiting_accept';
                $lead->next_action_at = now()->addSeconds(static::delaySeconds(['value' => $step['accept_wait_days'] ?? 14, 'unit' => 'days']));
                $lead->save();
                $this->log("Lead {$lead->id}: invited {$contact->full_name}");

                return ['state' => 'wait_accept'];

            case 'message':
            case 'inmail':
                if ($type === 'message' && $contact->connection_status !== 'connected') {
                    // Not connected: with Premium (InMail) or to an Open Profile it can still go out directly.
                    if (! $account->is_premium && ! $contact->is_open_profile) {
                        $this->record('message', 'failed', $lead, $account, null, ['error' => 'Not connected, step skipped. Messaging people you are not connected to needs LinkedIn Premium (InMail) on this account.']);

                        return ['acted' => false];
                    }
                    $type = 'inmail';
                }
                [$text, $variant] = $this->pickText($step, $lead);
                $body = ! empty($step['ai']) ? AiService::writeMessage($kb, $contact, 'follow-up', $step['ai_instructions'] ?? null) : Personalizer::render($text, $contact, $account);
                if (! $body) {
                    return $fail('Empty message');
                }
                $subject = $type === 'inmail' ? Personalizer::render($step['subject'] ?? 'Quick question', $contact, $account) : null;
                $r = $type === 'inmail' ? $driver->inmail($account, $contact, $subject, $body) : $driver->message($account, $contact, $body);
                if (! ($r['ok'] ?? false)) {
                    return $fail($r['error'] ?? 'failed');
                }
                $this->record($type, $driver->mode(), $lead, $account, $body, array_merge($r['meta'] ?? [], ['variant' => $variant]));
                $this->logOutbound($campaign, $contact, $account, $body, $subject, 'linkedin');
                $contact->update(['last_contacted_at' => now(), 'lead_status' => in_array($contact->lead_status, ['new']) ? 'contacted' : $contact->lead_status]);
                $lead->variant = $lead->variant ?: $variant;
                $this->log("Lead {$lead->id}: $type sent to {$contact->full_name}");

                return ['acted' => true];

            case 'email':
                $mailbox = $campaign->emailAccount;
                if (! $contact->email || ! $mailbox) {
                    $this->record('email', 'failed', $lead, $account, null, ['error' => $contact->email ? 'No mailbox picked' : 'No email for contact']);

                    return ['acted' => false];
                }
                $subject = Personalizer::render($step['subject'] ?? 'Quick question', $contact, $account);
                [$text] = $this->pickText($step, $lead);
                $body = ! empty($step['ai']) ? AiService::writeMessage($kb, $contact, 'email', $step['ai_instructions'] ?? null) : Personalizer::render($text, $contact, $account);
                $r = EmailSender::send($mailbox, $contact->email, $subject, $body);
                $this->record('email', $r['ok'] ? $r['mode'] : 'failed', $lead, $account, $body, ['subject' => $subject, 'error' => $r['error'] ?? null]);
                if ($r['ok']) {
                    $this->logOutbound($campaign, $contact, $account, $body, $subject, 'email');
                }

                return ['acted' => false];

            case 'find_email':
                $r = EmailFinder::find($contact);
                $this->record('email_found', $r['email'] ? 'done' : 'failed', $lead, $account, $r['email'], $r);

                return ['acted' => false];

            case 'withdraw':
                if ($contact->connection_status !== 'pending') {
                    return ['acted' => false];
                }
                $r = $driver->withdraw($account, $contact);
                if (! ($r['ok'] ?? false)) {
                    return $fail($r['error'] ?? 'failed');
                }
                $this->record('withdraw', $driver->mode(), $lead, $account);
                $contact->update(['connection_status' => 'withdrawn']);
                $contact->linkAccount($account->id, 'withdrawn');

                return ['acted' => true];

            case 'wait':
            default:
                return ['acted' => false];
        }
    }

    public function logOutbound(?Campaign $campaign, Contact $contact, LinkedinAccount $account, string $body, ?string $subject, string $channel): void
    {
        $conv = Conversation::forContact($contact, $account, $channel, $campaign?->id);
        Message::create(['conversation_id' => $conv->id, 'direction' => 'out', 'body' => $body, 'subject' => $subject, 'status' => 'sent', 'sent_at' => now()]);
        $conv->update(['last_message_at' => now(), 'waiting_on' => 'them', 'campaign_id' => $conv->campaign_id ?? $campaign?->id]);
    }

    public function handleAccepted(LinkedinAccount $account, Contact $contact): void
    {
        if ($contact->connection_status !== 'connected') {
            $contact->update(['connection_status' => 'connected', 'connected_at' => now()]);
            $contact->linkAccount($account->id, 'connected');
            Activity::create([
                'workspace_id' => $contact->workspace_id, 'linkedin_account_id' => $account->id,
                'contact_id' => $contact->id, 'type' => 'accepted', 'status' => Drivers::for($account)->mode(),
            ]);
        }
        $leads = CampaignLead::where('contact_id', $contact->id)->where('status', 'waiting')->with('campaign')->get();
        foreach ($leads as $lead) {
            $lead->accepted_at = now();
            $lead->last_event = 'accepted';
            $path = static::branchPath($lead->campaign->steps ?? [], $lead->current_step, 'accepted');
            $activityId = Activity::where('campaign_lead_id', $lead->id)->where('type', 'invite')->latest()->value('id');
            if ($activityId) {
                Activity::where('id', $activityId)->update(['meta->accepted' => true]);
            }
            $this->moveTo($lead, $lead->campaign->steps ?? [], $path, false);
            $this->log("Lead {$lead->id}: {$contact->full_name} accepted");
        }
    }

    protected function completeFinishedCampaigns(): void
    {
        Campaign::where('status', 'running')->whereNotNull('started_at')->each(function (Campaign $c) {
            $open = $c->leads()->whereIn('status', ['queued', 'in_progress', 'waiting'])->exists();
            $searching = ($c->settings['lead_search']['enabled'] ?? false) && ! ($c->settings['lead_search_state']['done'] ?? false)
                && empty($c->settings['finding_stopped']);
            if (! $open && ! $searching && $c->leads()->exists()) {
                $c->update(['status' => 'completed', 'completed_at' => now()]);
                $this->log("Campaign {$c->id} completed");
            }
        });
    }

    protected function processReminders(): void
    {
        $due = \App\Models\Reminder::where('status', 'pending')->where('type', 'scheduled_message')->where('scheduled_for', '<=', now())->with('conversation.contact')->get();
        foreach ($due as $r) {
            $conv = $r->conversation;
            if (! $conv || ! $conv->linkedinAccount) {
                continue;
            }
            $res = Messenger::send($conv, $r->details ?? '');
            $r->update(['status' => $res['ok'] ? 'sent' : 'pending']);
        }
    }
}
