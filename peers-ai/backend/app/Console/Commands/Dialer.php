<?php

namespace App\Console\Commands;

use App\Models\Call;
use App\Models\Campaign;
use App\Models\CampaignContact;
use App\Services\Analyzer;
use App\Services\Telephony;
use App\Support\Conf;
use Illuminate\Console\Command;

/** Every minute: close forgotten test calls, and let running campaigns place their next calls. */
class Dialer extends Command
{
    protected $signature = 'ai:dialer';

    protected $description = 'Peers AI dialer and call clean-up';

    public function handle(): int
    {
        // Browser tests that were left open (tab closed) end after 15 quiet minutes.
        foreach (Call::where('status', 'ongoing')->whereIn('channel', ['web_call', 'chat'])->where('updated_at', '<', now()->subMinutes(15))->get() as $c) {
            $c->update(['status' => 'ended', 'ended_at' => $c->updated_at, 'end_reason' => 'silence', 'duration_ms' => (int) $c->started_at?->diffInMilliseconds($c->updated_at)]);
            Analyzer::run($c->fresh());
        }
        // Phone calls stuck in "registered" (provider never answered back) are marked failed.
        Call::where('channel', 'phone_call')->where('status', 'registered')->where('created_at', '<', now()->subMinutes(10))->update(['status' => 'error', 'end_reason' => 'no_answer']);

        foreach (Campaign::whereIn('status', ['running', 'scheduled'])->with('agent', 'phoneNumber')->get() as $camp) {
            if ($camp->status === 'scheduled' && $camp->starts_at && $camp->starts_at->isFuture()) {
                continue;
            }
            if ($camp->status === 'scheduled') {
                $camp->update(['status' => 'running']);
            }
            if (! $camp->agent || ! $camp->phoneNumber || ! Telephony::voiceUrl($camp->workspace_id)) {
                continue;
            }
            $s = $camp->settings ?? [];
            $now = now('Asia/Kolkata');
            $w = $s['window'] ?? ['start' => '10:00', 'end' => '19:00', 'days' => [1, 2, 3, 4, 5, 6]];
            $hours = Conf::get('compliance', [], $camp->workspace_id)['calling_hours'] ?? ['start' => '09:00', 'end' => '21:00'];
            $start = max($w['start'], $hours['start']);
            $end = min($w['end'], $hours['end']);
            if (! in_array($now->dayOfWeekIso, $w['days'] ?? []) || $now->format('H:i') < $start || $now->format('H:i') >= $end) {
                continue;
            }
            if ($camp->kind === 'auto' && ! empty($s['rules']['tags'])) {
                $q = \App\Models\Contact::where('workspace_id', $camp->workspace_id)->whereNotNull('phone');
                $q->where(fn ($w) => collect($s['rules']['tags'])->each(fn ($t) => $w->orWhereJsonContains('tags', $t)));
                foreach ($q->pluck('id') as $cid) {
                    CampaignContact::firstOrCreate(['campaign_id' => $camp->id, 'contact_id' => $cid], ['status' => 'queued']);
                }
            }
            $busy = CampaignContact::where('campaign_id', $camp->id)->where('status', 'calling')->count();
            $free = max(0, (int) ($s['concurrency'] ?? 1) - $busy);
            $rows = CampaignContact::where('campaign_id', $camp->id)->where('status', 'queued')
                ->where(fn ($q) => $q->whereNull('next_attempt_at')->orWhere('next_attempt_at', '<=', now()))
                ->with('contact')->orderBy('id')->limit($free)->get();
            foreach ($rows as $row) {
                if (! $row->contact?->phone || (($s['skip_dnc'] ?? true) && $row->contact->do_not_call)) {
                    $row->update(['status' => 'skipped']);
                    continue;
                }
                $vars = array_merge($row->contact->fields ?? [], $row->variables ?? [], array_filter(['first_name' => $row->contact->first_name, 'last_name' => $row->contact->last_name]));
                $r = Telephony::dial($camp->phoneNumber, $row->contact->phone, $camp->agent_id, $vars, $row->contact_id, $camp->id);
                $call = isset($r['call']) ? Call::where('uid', $r['call'])->first() : null;
                $row->update(['status' => $r['ok'] ? 'calling' : 'queued', 'attempts' => $row->attempts + 1, 'last_call_id' => $call?->id,
                    'next_attempt_at' => $r['ok'] ? null : now()->addMinutes((int) ($s['retry_gap_min'] ?? 60))]);
                if (! $r['ok'] && $row->attempts > (int) ($s['retries'] ?? 1)) {
                    $row->update(['status' => 'failed']);
                }
            }
            // Finished calls move their row on: done, or back to the queue for a retry.
            foreach (CampaignContact::where('campaign_id', $camp->id)->where('status', 'calling')->with('lastCall')->get() as $row) {
                $c = $row->lastCall;
                if (! $c || in_array($c->status, ['registered', 'ongoing'])) {
                    continue;
                }
                $unanswered = in_array($c->end_reason, ['no_answer', 'busy', 'dial_failed', 'voicemail']) || $c->status === 'error';
                if ($unanswered && $row->attempts <= (int) ($s['retries'] ?? 1)) {
                    $row->update(['status' => 'queued', 'next_attempt_at' => now()->addMinutes((int) ($s['retry_gap_min'] ?? 60))]);
                } else {
                    $row->update(['status' => $unanswered ? 'failed' : 'done']);
                }
            }
            if ($camp->kind === 'standard' && ! CampaignContact::where('campaign_id', $camp->id)->whereIn('status', ['queued', 'calling'])->exists() && CampaignContact::where('campaign_id', $camp->id)->exists()) {
                $camp->update(['status' => 'completed']);
            }
        }

        return self::SUCCESS;
    }
}
