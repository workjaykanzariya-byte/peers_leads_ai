<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;

/** Minimal HubSpot contact upsert using a private-app token. */
class HubspotSync
{
    public static function pushContact(string $token, array $c): array
    {
        $props = array_filter([
            'firstname' => $c['first_name'] ?? null,
            'lastname' => $c['last_name'] ?? null,
            'email' => $c['email'] ?? null,
            'jobtitle' => $c['job_title'] ?? null,
            'company' => $c['company'] ?? null,
            'website' => $c['linkedin_url'] ?? null,
        ]);
        $res = Http::withToken($token)->timeout(10)->post('https://api.hubapi.com/crm/v3/objects/contacts', ['properties' => $props]);

        return ['ok' => $res->successful() || $res->status() === 409, 'status' => $res->status()];
    }

    public static function test(string $token): bool
    {
        return Http::withToken($token)->timeout(10)->get('https://api.hubapi.com/crm/v3/objects/contacts', ['limit' => 1])->successful();
    }
}
