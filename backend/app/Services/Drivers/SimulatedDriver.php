<?php

namespace App\Services\Drivers;

use App\Models\Activity;
use App\Models\AppSetting;
use App\Models\Contact;
use App\Models\LinkedinAccount;
use Carbon\Carbon;

/**
 * Safe test driver: nothing is sent to LinkedIn. Acceptances and replies are
 * generated with realistic rates so every screen and workflow can be tested.
 */
class SimulatedDriver implements LinkedinDriver
{
    public const REPLIES = [
        'interested' => [
            'Sure, happy to talk. When works for you?',
            'Sounds interesting, tell me more.',
            'Yes, I would like to know more about Peers Global. Can we do a call this week?',
            'Thanks for reaching out. Send me the details and let us set up a call.',
        ],
        'question' => [
            'How much does the membership cost?',
            'What exactly do members get? Is it only India or global?',
            'How does it work for a company of 20 people?',
        ],
        'objection' => [
            'We already use another network for this.',
            'Not now, maybe next quarter.',
            'Busy right now, no budget this year.',
        ],
        'not_interested' => [
            'Not interested, thanks.',
            'No thanks, please do not message me again.',
        ],
        'out_of_office' => [
            'I am out of office on vacation and back on Monday. I will reply then.',
        ],
        'conversation' => [
            'Thanks for connecting! Good to meet you too.',
            'Hi! Thanks, how is business going on your side?',
        ],
    ];

    public function mode(): string
    {
        return 'simulated';
    }

    protected function fast(): bool
    {
        return (bool) AppSetting::get('engine.fast_mode', true);
    }

    /** Fast mode: seconds (min..max * 15s). Normal: hours. */
    protected function later(int $minUnits, int $maxUnits, int $minHours, int $maxHours): Carbon
    {
        return $this->fast()
            ? now()->addSeconds(random_int($minUnits * 15, $maxUnits * 15))
            : now()->addMinutes(random_int($minHours * 60, $maxHours * 60));
    }

    public function checkSession(LinkedinAccount $a): array
    {
        return ['ok' => true, 'status' => 'connected'];
    }

    public function visit(LinkedinAccount $a, Contact $c): array
    {
        return ['ok' => true];
    }

    public function follow(LinkedinAccount $a, Contact $c): array
    {
        return ['ok' => true];
    }

    public function like(LinkedinAccount $a, Contact $c): array
    {
        return ['ok' => true];
    }

    public function invite(LinkedinAccount $a, Contact $c, ?string $note): array
    {
        $rate = (float) AppSetting::get('engine.sim_accept_rate', 0.45);
        $accept = mt_rand() / mt_getrandmax() < $rate;

        return ['ok' => true, 'meta' => ['sim_accept_at' => $accept ? $this->later(1, 4, 3, 48)->toIso8601String() : null]];
    }

    public function message(LinkedinAccount $a, Contact $c, string $body): array
    {
        return ['ok' => true, 'meta' => $this->maybeReply()];
    }

    public function inmail(LinkedinAccount $a, Contact $c, ?string $subject, string $body): array
    {
        if (! $c->is_open_profile) {
            return ['ok' => false, 'error' => 'Not an Open Profile, free InMail not possible'];
        }

        return ['ok' => true, 'meta' => $this->maybeReply()];
    }

    protected function maybeReply(): array
    {
        $rate = (float) AppSetting::get('engine.sim_reply_rate', 0.35);
        if (mt_rand() / mt_getrandmax() >= $rate) {
            return ['sim_reply_at' => null];
        }
        $weights = ['interested' => 30, 'question' => 20, 'objection' => 15, 'not_interested' => 15, 'out_of_office' => 5, 'conversation' => 15];
        $roll = random_int(1, array_sum($weights));
        foreach ($weights as $cat => $w) {
            if (($roll -= $w) <= 0) {
                break;
            }
        }
        $pool = self::REPLIES[$cat];

        return ['sim_reply_at' => $this->later(1, 5, 2, 36)->toIso8601String(), 'sim_reply' => $pool[array_rand($pool)]];
    }

    public function withdraw(LinkedinAccount $a, Contact $c): array
    {
        return ['ok' => true];
    }

    public function poll(LinkedinAccount $a): array
    {
        $events = [];
        $acts = Activity::where('linkedin_account_id', $a->id)
            ->whereIn('type', ['invite', 'message', 'inmail'])
            ->where('status', 'simulated')
            ->where('created_at', '>=', now()->subDays(60))
            ->where(function ($q) {
                $q->whereNotNull('meta->sim_accept_at')->orWhereNotNull('meta->sim_reply_at');
            })
            ->whereNull('meta->sim_done')
            ->get();

        foreach ($acts as $act) {
            $meta = $act->meta;
            $due = $act->type === 'invite' ? ($meta['sim_accept_at'] ?? null) : ($meta['sim_reply_at'] ?? null);
            if (! $due || Carbon::parse($due)->isFuture()) {
                continue;
            }
            if ($act->type === 'invite') {
                $events[] = ['type' => 'accepted', 'contact_id' => $act->contact_id];
            } else {
                $events[] = ['type' => 'reply', 'contact_id' => $act->contact_id, 'body' => $meta['sim_reply'] ?? 'Thanks!'];
            }
            $meta['sim_done'] = true;
            $act->meta = $meta;
            $act->save();
        }

        return $events;
    }

    public function search(LinkedinAccount $a, string $url, int $limit): array
    {
        return DemoProfiles::make(min($limit, 100), $url);
    }

    public function findPeople(LinkedinAccount $a, array $q): array
    {
        $page = (int) ($q['start_page'] ?? 1);

        return ['ok' => true, 'profiles' => DemoProfiles::make(min((int) ($q['limit'] ?? 10), 50), ($q['keywords'] ?? 'search').'-'.$page), 'next_page' => $page + 1];
    }

    public function connections(LinkedinAccount $a, int $limit): array
    {
        return DemoProfiles::make(min($limit, 25), 'connections');
    }
}
