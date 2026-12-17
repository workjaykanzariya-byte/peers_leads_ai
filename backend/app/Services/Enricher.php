<?php

namespace App\Services;

use App\Models\AppSetting;
use App\Models\Contact;
use Illuminate\Support\Facades\Http;

/**
 * Optional email/phone lookup through a paid data provider (like Lusha's own database).
 * Off until an API key is saved under Settings → Chrome extension.
 */
class Enricher
{
    public static function provider(): array
    {
        $p = (string) AppSetting::get('enrich.provider', '');

        return ['provider' => $p ?: null, 'enabled' => $p !== '' && (bool) AppSetting::get('enrich.key')];
    }

    protected static function key(): ?string
    {
        $k = AppSetting::get('enrich.key');
        try {
            return $k ? decrypt($k) : null;
        } catch (\Throwable) {
            return null;
        }
    }

    /** Pulls every email address and phone number out of a provider's JSON answer, whatever its exact shape. */
    protected static function collect($data, array &$out = ['emails' => [], 'phones' => []]): array
    {
        if (is_array($data)) {
            foreach ($data as $k => $v) {
                if (is_string($v)) {
                    if (preg_match('/^(email|emailAddress|address)$/i', (string) $k) && filter_var($v, FILTER_VALIDATE_EMAIL)) {
                        $out['emails'][] = $v;
                    } elseif (preg_match('/^(number|phone|phoneNumber|internationalNumber|sanitized_number)$/i', (string) $k) && preg_match('/\d{6,}/', preg_replace('/\D/', '', $v))) {
                        $out['phones'][] = $v;
                    }
                } elseif (is_array($v)) {
                    static::collect($v, $out);
                }
            }
        }
        $out['emails'] = array_values(array_unique($out['emails']));
        $out['phones'] = array_values(array_unique($out['phones']));

        return $out;
    }

    /** Returns ['source' => provider, 'email' => ..., 'phone' => ...] or null when nothing was found / not set up. */
    public static function enrich(Contact $c, bool $persist = true): ?array
    {
        $p = static::provider();
        $key = static::key();
        if (! $p['enabled'] || ! $key) {
            return null;
        }
        try {
            if ($p['provider'] === 'apollo') {
                $r = Http::timeout(20)->withHeaders(['x-api-key' => $key])->post('https://api.apollo.io/api/v1/people/match', array_filter([
                    'linkedin_url' => $c->linkedin_url, 'first_name' => $c->first_name, 'last_name' => $c->last_name,
                    'organization_name' => $c->company, 'reveal_personal_emails' => true,
                ]));
                if (! $r->ok()) {
                    return ['source' => null, 'note' => 'Apollo: '.($r->json('error') ?? 'HTTP '.$r->status())];
                }
                $person = $r->json('person') ?? [];
                $email = $person['email'] ?? (($person['personal_emails'] ?? [])[0] ?? null);
                $phone = (($person['phone_numbers'] ?? [])[0]['sanitized_number'] ?? null);
                if (str_contains((string) $email, 'email_not_unlocked')) {
                    $email = null;
                }
            } elseif ($p['provider'] === 'lusha') {
                // Lusha's official API (needs an API-enabled Lusha plan): email = 1 credit, phone = 5 credits.
                $q = array_filter(['linkedinUrl' => $c->linkedin_url, 'revealEmails' => 'true', 'revealPhones' => 'true']);
                if (! $c->linkedin_url) {
                    $q += array_filter(['firstName' => $c->first_name, 'lastName' => $c->last_name, 'companyName' => $c->company]);
                }
                $r = Http::timeout(25)->withHeaders(['api_key' => $key])->get('https://api.lusha.com/v2/person', $q);
                if (! $r->ok()) {
                    $why = $r->json('message') ?? $r->json('error.message') ?? $r->json('error') ?? 'HTTP '.$r->status();
                    return ['source' => null, 'note' => 'Lusha: '.(is_string($why) ? $why : json_encode($why))];
                }
                $found = static::collect($r->json());
                $email = $found['emails'][0] ?? null;
                $phone = $found['phones'][0] ?? null;
            } elseif ($p['provider'] === 'hunter') {
                $domain = EmailFinder::domainFor($c);
                if (! $domain) {
                    return ['source' => null, 'note' => 'Hunter needs the company website'];
                }
                $r = Http::timeout(20)->get('https://api.hunter.io/v2/email-finder', [
                    'domain' => $domain, 'first_name' => $c->first_name, 'last_name' => $c->last_name, 'api_key' => $key,
                ]);
                if (! $r->ok()) {
                    return ['source' => null, 'note' => 'Hunter: '.($r->json('errors.0.details') ?? 'HTTP '.$r->status())];
                }
                $email = $r->json('data.email');
                $phone = $r->json('data.phone_number');
            } else {
                return null;
            }
        } catch (\Throwable $e) {
            return ['source' => null, 'note' => $p['provider'].': '.$e->getMessage()];
        }
        $upd = [];
        if ($email) {
            $upd['email'] = $email;
            $upd['email_status'] = $p['provider'];
        }
        if ($phone && (! $c->phone || $p['provider'] === 'lusha')) {
            $upd['phone'] = $phone;
        }
        if ($upd && $persist) {
            $c->update($upd);
        }

        return ($email || $phone) ? ['source' => $p['provider'], 'email' => $email, 'phone' => $phone] : ['source' => null, 'note' => ucfirst($p['provider']).' had no email for this person'];
    }
}
