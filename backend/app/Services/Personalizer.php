<?php

namespace App\Services;

use App\Models\Contact;
use App\Models\LinkedinAccount;

/** Fills {first_name}-style variables and {option a|option b} spintax. */
class Personalizer
{
    public const VARIABLES = [
        'first_name', 'last_name', 'full_name', 'company', 'job_title', 'headline', 'location', 'industry',
        'my_first_name', 'my_name', 'my_company',
    ];

    public static function render(?string $text, Contact $contact, ?LinkedinAccount $account = null): string
    {
        if (! $text) {
            return '';
        }
        $myName = $account?->name ?? '';
        $vars = [
            'first_name' => $contact->first_name ?: 'there',
            'last_name' => $contact->last_name ?? '',
            'full_name' => $contact->full_name ?: 'there',
            'company' => $contact->company ?: 'your company',
            'job_title' => $contact->job_title ?: ($contact->headline ?: ''),
            'headline' => $contact->headline ?? '',
            'location' => $contact->location ?? '',
            'industry' => $contact->industry ?: 'your industry',
            'my_first_name' => explode(' ', trim($myName))[0] ?? '',
            'my_name' => $myName,
            'my_company' => \App\Models\AppSetting::get('company.name', 'Peers Global'),
        ];
        // Accept {first_name}, {{first_name}}, {FIRST_NAME}, {firstName}
        $text = preg_replace_callback('/\{\{?\s*([A-Za-z_]+)\s*\}?\}/', function ($m) use ($vars) {
            $key = strtolower(preg_replace('/(?<!^)[A-Z]/', '_$0', $m[1]));
            $key = str_replace('__', '_', $key);
            if (array_key_exists($key, $vars)) {
                return $vars[$key];
            }
            if (str_contains($m[1], '|')) {
                return $m[0];
            }
            return $m[0];
        }, $text);
        // Spintax {Hi|Hello}
        $text = preg_replace_callback('/\{([^{}]*\|[^{}]*)\}/', function ($m) {
            $opts = explode('|', $m[1]);
            return trim($opts[array_rand($opts)]);
        }, $text);

        return trim($text);
    }
}
