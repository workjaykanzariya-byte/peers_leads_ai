<?php

namespace App\Services;

use App\Models\Contact;

/** Writes what the "details" read found (photo, contact info, company page) onto a contact. */
class ProfileDetails
{
    public static function apply(Contact $c, array $r): Contact
    {
        $p = $r['profile'] ?? [];
        $upd = [];
        foreach (['avatar_url', 'headline', 'location', 'job_title', 'company', 'about'] as $k) {
            if (! empty($p[$k]) && ($k === 'avatar_url' || empty($c->{$k}))) {
                $upd[$k] = $p[$k];
            }
        }
        if (($p['degree'] ?? '') === '1st' && $c->connection_status !== 'connected') {
            $upd['connection_status'] = 'connected';
            $upd['connected_at'] = $c->connected_at ?? now();
        }
        $ci = $r['contact_info'] ?? null;
        if (is_array($ci)) { // read, even when the person shares no email or phone (so it is not read again and again)
            if (! empty($ci['emails'][0]) && (! $c->email || $c->email_status === 'guessed')) {
                $upd['email'] = $ci['emails'][0];
                $upd['email_status'] = 'linkedin';
            }
            if (! empty($ci['phones'][0])) {
                $upd['phone'] = $ci['phones'][0];
            }
            $custom = $c->custom_fields ?? [];
            $custom['linkedin_contact_info'] = array_filter($ci + ['read_at' => now()->toDateTimeString()]);
            $upd['custom_fields'] = $custom;
        }
        if ($upd) {
            $c->fill($upd)->save();
        }
        CompanyInfo::attach($c, $r['company'] ?? null);

        return $c->fresh();
    }
}
