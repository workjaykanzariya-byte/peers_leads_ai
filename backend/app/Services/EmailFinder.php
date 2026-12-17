<?php

namespace App\Services;

use App\Models\Contact;

/** Guesses a work email from name + company domain and checks the domain has mail servers. */
class EmailFinder
{
    public static function domainFor(Contact $c): ?string
    {
        if ($c->website) {
            $host = parse_url(str_starts_with($c->website, 'http') ? $c->website : 'https://'.$c->website, PHP_URL_HOST);
            if ($host) {
                return preg_replace('/^www\./', '', strtolower($host));
            }
        }
        if ($c->company) {
            $slug = preg_replace('/[^a-z0-9]/', '', strtolower(preg_replace('/\b(pvt|ltd|private|limited|llp|inc|llc|technologies|solutions)\b/i', '', $c->company)));
            if ($slug) {
                return $slug.'.com';
            }
        }

        return null;
    }

    public static function find(Contact $c): array
    {
        if ($c->email) {
            return ['email' => $c->email, 'status' => $c->email_status ?? 'found'];
        }
        $domain = static::domainFor($c);
        $f = preg_replace('/[^a-z]/', '', strtolower((string) $c->first_name));
        $l = preg_replace('/[^a-z]/', '', strtolower((string) $c->last_name));
        if (! $domain || ! $f) {
            $c->update(['email_status' => 'not_found']);

            return ['email' => null, 'status' => 'not_found'];
        }
        $hasMx = @checkdnsrr($domain, 'MX');
        if (! $hasMx) {
            $c->update(['email_status' => 'not_found']);

            return ['email' => null, 'status' => 'not_found', 'reason' => "No mail server for $domain"];
        }
        $email = $l ? "$f.$l@$domain" : "$f@$domain";
        $c->update(['email' => $email, 'email_status' => 'guessed']);

        return ['email' => $email, 'status' => 'guessed', 'patterns' => array_values(array_filter(["$f@$domain", $l ? "$f$l@$domain" : null, $l ? $f[0]."$l@$domain" : null]))];
    }
}
