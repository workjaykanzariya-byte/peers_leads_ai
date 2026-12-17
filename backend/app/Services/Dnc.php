<?php

namespace App\Services;

use App\Models\Contact;
use App\Models\DncEntry;

/** Do-not-contact list checks. */
class Dnc
{
    protected static array $cache = [];

    public static function blocks(Contact $c): bool
    {
        $entries = static::$cache[$c->workspace_id] ??= DncEntry::where('workspace_id', $c->workspace_id)->get(['type', 'value'])->toArray();
        foreach ($entries as $e) {
            $v = strtolower(trim($e['value']));
            if ($v === '') {
                continue;
            }
            switch ($e['type']) {
                case 'linkedin_url':
                    if ($c->linkedin_url && rtrim(strtolower($c->linkedin_url), '/') === rtrim($v, '/')) return true;
                    if ($c->public_id && str_contains($v, strtolower($c->public_id))) return true;
                    break;
                case 'email':
                    if ($c->email && strtolower($c->email) === $v) return true;
                    break;
                case 'domain':
                    if ($c->email && str_ends_with(strtolower($c->email), '@'.ltrim($v, '@'))) return true;
                    if ($c->website && str_contains(strtolower($c->website), $v)) return true;
                    break;
                case 'company':
                    if ($c->company && strtolower($c->company) === $v) return true;
                    break;
                case 'keyword':
                    if (str_contains(strtolower($c->headline.' '.$c->job_title.' '.$c->company), $v)) return true;
                    break;
            }
        }

        return false;
    }

    public static function flush(): void
    {
        static::$cache = [];
    }
}
