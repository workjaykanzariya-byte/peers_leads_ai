<?php

namespace App\Services;

use App\Models\Activity;
use App\Models\LinkedinAccount;
use Carbon\Carbon;

/** Daily limits and working hours for each LinkedIn account. */
class Limits
{
    public const DEFAULTS = [
        // 0 = no limit. Owner's decision (10 Dec 2026): no daily caps, no gaps, no working hours.
        'invite' => 0,
        'message' => 0,
        'visit' => 0,
        'inmail' => 0,
        'like' => 0,
        'follow' => 0,
        'withdraw_after_days' => 21,
        'min_gap_seconds' => 0,
        'max_gap_seconds' => 0,
    ];

    public const MAX = [
        'invite' => 35,
        'message' => 80,
        'visit' => 120,
        'inmail' => 25,
        'like' => 60,
        'follow' => 60,
    ];

    public const HOURS = [
        'days' => [1, 2, 3, 4, 5],
        'start' => '09:00',
        'end' => '18:00',
    ];

    public static function forAccount(LinkedinAccount $a): array
    {
        // No limits on our side: every daily cap is 0 (= unlimited) and there is no gap.
        return array_merge(array_merge(self::DEFAULTS, $a->limits ?? []), array_fill_keys(array_keys(self::MAX), 0), ['min_gap_seconds' => 0, 'max_gap_seconds' => 0]);
    }

    public static function hours(LinkedinAccount $a): array
    {
        return array_merge(self::HOURS, $a->working_hours ?? []);
    }

    /** Actions of this type counted today (account time zone). */
    public static function usedToday(LinkedinAccount $a, string $type): int
    {
        $start = Carbon::now($a->timezone ?: config('app.display_timezone'))->startOfDay()->utc();
        $types = $type === 'message' ? ['message'] : [$type];

        return Activity::where('linkedin_account_id', $a->id)
            ->whereIn('type', $types)
            ->whereIn('status', ['done', 'simulated'])
            ->where('created_at', '>=', $start)
            ->count();
    }

    public static function remaining(LinkedinAccount $a, string $type): int
    {
        $limits = static::forAccount($a);
        if (! isset($limits[$type]) || (int) $limits[$type] <= 0) {
            return PHP_INT_MAX;
        }

        return max(0, $limits[$type] - static::usedToday($a, $type));
    }

    public static function usage(LinkedinAccount $a): array
    {
        $limits = static::forAccount($a);
        $out = [];
        foreach (['invite', 'message', 'visit', 'inmail', 'like', 'follow'] as $t) {
            $out[$t] = ['used' => static::usedToday($a, $t), 'limit' => $limits[$t]];
        }

        return $out;
    }

    public static function inWorkingHours(LinkedinAccount $a, ?Carbon $now = null): bool
    {
        return true; // No working-hours restriction (owner's decision).
        if (\App\Models\AppSetting::get('engine.ignore_hours', false)) {
            return true;
        }
        $h = static::hours($a);
        $now = ($now ?? Carbon::now())->copy()->setTimezone($a->timezone ?: config('app.display_timezone'));
        if (! in_array((int) $now->isoWeekday(), array_map('intval', $h['days']))) {
            return false;
        }
        $hm = $now->format('H:i');

        return $hm >= $h['start'] && $hm < $h['end'];
    }

    /** Is "now" inside a campaign's own sending schedule (days/start/end), in the account's time zone? Empty schedule = always. */
    public static function inCampaignSchedule(LinkedinAccount $a, ?array $schedule, ?Carbon $now = null): bool
    {
        return true; // No sending-schedule restriction (owner's decision).
        if (\App\Models\AppSetting::get('engine.ignore_hours', false) || empty($schedule)) {
            return true;
        }
        $now = ($now ?? Carbon::now())->copy()->setTimezone($a->timezone ?: config('app.display_timezone'));
        if (! empty($schedule['days']) && ! in_array((int) $now->isoWeekday(), array_map('intval', $schedule['days']))) {
            return false;
        }
        $hm = $now->format('H:i');
        if (! empty($schedule['start']) && $hm < $schedule['start']) {
            return false;
        }
        if (! empty($schedule['end']) && $hm >= $schedule['end']) {
            return false;
        }

        return true;
    }
}
