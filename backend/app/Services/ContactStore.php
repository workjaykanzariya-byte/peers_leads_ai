<?php

namespace App\Services;

use App\Models\Contact;

/** Insert or merge a contact by LinkedIn public id / email (used by imports, syncs and campaign lead search). */
class ContactStore
{
    public static function upsert(array $p, int $ws, ?array $icp = null): Contact
    {
        $url = $p['linkedin_url'] ?? null;
        if ($url) {
            $url = preg_replace('/\?.*$/', '', trim($url));
            if (! str_starts_with($url, 'http')) {
                $url = 'https://'.ltrim($url, '/');
            }
            $p['linkedin_url'] = rtrim($url, '/').'/';
            $p['public_id'] = $p['public_id'] ?? basename(rtrim(parse_url($url, PHP_URL_PATH) ?? '', '/'));
        }
        $existing = null;
        if (! empty($p['public_id'])) {
            $existing = Contact::where('workspace_id', $ws)->where('public_id', $p['public_id'])->first();
        }
        if (! $existing && ! empty($p['email'])) {
            $existing = Contact::where('workspace_id', $ws)->where('email', $p['email'])->first();
        }
        $p = array_filter($p, fn ($v) => $v !== null && $v !== '');
        if ($existing) {
            if (isset($p['tags'])) {
                $p['tags'] = array_values(array_unique(array_merge($existing->tags ?? [], $p['tags'])));
            }
            // Never downgrade a known connection status from search results.
            if (isset($p['connection_status']) && $p['connection_status'] === 'none') {
                unset($p['connection_status']);
            }
            $existing->fill($p)->save();
            $c = $existing;
        } else {
            $c = Contact::create($p + ['workspace_id' => $ws]);
        }
        IcpScorer::apply($c, $icp);

        return $c;
    }

    /** Fields a driver profile may set on a contact. */
    public static function clean(array $p): array
    {
        $allowed = ['first_name', 'last_name', 'headline', 'job_title', 'company', 'location', 'industry', 'linkedin_url', 'public_id', 'email', 'avatar_url', 'is_premium', 'connection_status', 'source', 'tags', 'contact_list_id', 'linkedin_account_id'];

        return array_intersect_key($p, array_flip($allowed));
    }
}
