<?php

namespace App\Services;

use App\Models\EmailAccount;
use App\Services\Drivers\Drivers;
use Symfony\Component\Mailer\Mailer;
use Symfony\Component\Mailer\Transport\Smtp\EsmtpTransport;
use Symfony\Component\Mime\Email;

/** Sends email through a connected mailbox (SMTP). Simulated unless Live mode is on. */
class EmailSender
{
    public static function warmupLimit(EmailAccount $m): int
    {
        if (! $m->warmup_enabled || ! $m->warmup_started_on) {
            return $m->daily_limit;
        }
        $days = $m->warmup_started_on->diffInDays(now());
        // starts at 5/day and ramps to the full limit over 3 weeks
        $ramp = 5 + (int) floor(($m->daily_limit - 5) * min(1, $days / 21));

        return max(5, min($m->daily_limit, $ramp));
    }

    public static function sentToday(EmailAccount $m): int
    {
        return \App\Models\Activity::where('email_account_id', $m->id)->where('type', 'email')
            ->whereIn('status', ['done', 'simulated'])->where('created_at', '>=', now(config('app.display_timezone'))->startOfDay()->utc())->count();
    }

    public static function send(EmailAccount $m, string $to, string $subject, string $body, bool $forceLive = false): array
    {
        if (static::sentToday($m) >= static::warmupLimit($m)) {
            return ['ok' => false, 'error' => 'Daily email limit reached', 'mode' => 'failed'];
        }
        if (! Drivers::liveMode() && ! $forceLive) {
            return ['ok' => true, 'mode' => 'simulated'];
        }
        try {
            $transport = new EsmtpTransport($m->smtp_host, (int) ($m->smtp_port ?: 587), $m->smtp_encryption === 'ssl');
            $transport->setUsername((string) $m->smtp_username);
            $transport->setPassword((string) $m->smtp_password);
            $mailer = new Mailer($transport);
            $mailer->send((new Email())->from(new \Symfony\Component\Mime\Address($m->email, $m->from_name ?? ''))->to($to)->subject($subject)->text($body));

            return ['ok' => true, 'mode' => 'done'];
        } catch (\Throwable $e) {
            return ['ok' => false, 'error' => $e->getMessage(), 'mode' => 'failed'];
        }
    }

    public static function domainHealth(string $email): array
    {
        $domain = substr(strrchr($email, '@'), 1);
        $txt = @dns_get_record($domain, DNS_TXT) ?: [];
        $dmarc = @dns_get_record('_dmarc.'.$domain, DNS_TXT) ?: [];
        $spf = collect($txt)->first(fn ($r) => str_starts_with($r['txt'] ?? '', 'v=spf1'));

        return [
            'domain' => $domain,
            'mx' => (bool) @checkdnsrr($domain, 'MX'),
            'spf' => $spf['txt'] ?? null,
            'dmarc' => $dmarc[0]['txt'] ?? null,
            'checked_at' => now()->toIso8601String(),
        ];
    }
}
