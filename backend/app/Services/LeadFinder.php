<?php

namespace App\Services;

use App\Models\AppSetting;
use App\Models\Campaign;
use App\Models\CampaignLead;
use App\Models\ContactList;
use App\Models\LinkedinAccount;
use App\Services\Drivers\BrowserDriver;
use App\Services\Drivers\SimulatedDriver;

/**
 * Campaign lead search ("Find people on LinkedIn"): the campaign keeps its own
 * keywords; the engine searches LinkedIn with the campaign's account and adds the
 * people it finds as leads, a few at a time, until the campaign has enough.
 *
 * settings.lead_search = {enabled, keywords, network: ["S","O"], max_leads, per_run}
 * settings.lead_search_state = {next_page, last_run_at, found, done, message}
 */
class LeadFinder
{
    public static function due(Campaign $c, bool $fast): bool
    {
        $q = $c->settings['lead_search'] ?? null;
        if (! empty($c->settings['finding_stopped'])) {
            return false; // "Stop finding new leads": people already found carry on.
        }
        if (! ($q['enabled'] ?? false) || trim((string) ($q['keywords'] ?? '')) === '') {
            return false;
        }
        $st = $c->settings['lead_search_state'] ?? [];
        if ($st['done'] ?? false) {
            // Finished only because it hit "People in total"? Carry on if that number was raised or cleared.
            $geo = static::country($q);
            $keys = collect(explode(',', (string) $q['keywords']))->map(fn ($t) => trim($t))->filter()
                ->map(fn ($t) => $geo === static::INDIA ? $t : $t.'@'.($geo ?: 'any'));
            $morePages = collect($st['pages'] ?? [])->contains(fn ($v) => $v !== null) || empty($st['pages'])
                || $keys->contains(fn ($k) => ! array_key_exists($k, $st['pages'] ?? [])); // e.g. country changed
            $cap = (int) ($q['max_leads'] ?? 0) ?: PHP_INT_MAX;
            if (! ($morePages && static::usable($c) < $cap)) {
                return false;
            }
        }
        $max = (int) ($q['max_leads'] ?? 0) ?: PHP_INT_MAX; // 0 or empty = no limit
        if (static::usable($c) >= $max) {
            return false;
        }
        // Only search again when the queue is running low.
        if ($c->leads()->where('status', 'queued')->count() >= max(5, (int) ($q['per_run'] ?? 10))) {
            return false;
        }
        $last = isset($st['last_run_at']) ? strtotime($st['last_run_at']) : 0;

        return time() - $last >= 60;
    }

    /** Leads that count toward "People in total": people skipped (e.g. already in another campaign) don't. */
    public static function usable(Campaign $c): int
    {
        return $c->leads()->where('status', '!=', 'skipped')->count();
    }

    public static function run(Campaign $c, LinkedinAccount $account): string
    {
        $q = $c->settings['lead_search'];
        $st = $c->settings['lead_search_state'] ?? [];
        $max = (int) ($q['max_leads'] ?? 0) ?: PHP_INT_MAX; // 0 or empty = no limit
        $have = static::usable($c);
        $want = max(1, min((int) ($q['per_run'] ?? 10), $max - $have));
        $network = $q['network'] ?? ($c->type === 'message' ? ['F'] : ['S', 'O']);
        $driver = $account->driver === 'browser' ? new BrowserDriver() : new SimulatedDriver();
        // A city (or a country we don't know LinkedIn's id for yet): look its id up once, then reuse it.
        if ($driver instanceof BrowserDriver && ($need = static::needsLookup($q))) {
            [$text, $country, $field] = $need;
            $key = mb_strtolower($text.'|'.$country);
            $ids = AppSetting::get('geo.ids', []);
            if (empty($ids[$key])) {
                $r = $driver->geo($account, $text, $country);
                if (! ($r['ok'] ?? false)) {
                    $st['last_run_at'] = now()->toIso8601String();
                    $st['message'] = 'Location not found: '.($r['error'] ?? 'no answer');
                    static::save($c, $st);
                    if (str_starts_with((string) ($r['error'] ?? ''), 'signed_out')) {
                        $account->update(['status' => 'signed_out']);
                    }

                    return "Campaign {$c->id}: ".$st['message'];
                }
                $ids[$key] = $r['geo'];
                AppSetting::put('geo.ids', $ids);
            }
            $settings = $c->fresh()->settings;
            $settings['lead_search'][$field] = $ids[$key];
            $c->settings = $settings;
            $c->save();
            $q = $settings['lead_search'];

            return "Campaign {$c->id}: found LinkedIn's location for {$text}; searching next minute";
        }
        $geo = static::country($q);
        $skip = $c->leads()->join('contacts', 'contacts.id', '=', 'campaign_leads.contact_id')->pluck('contacts.public_id')->filter()->values()->all();

        // Several searches can be given, separated by commas ("Laravel developer, Project manager").
        $terms = array_values(array_filter(array_map('trim', explode(',', (string) $q['keywords']))));
        $pages = $st['pages'] ?? [];
        $pk = fn ($t) => $geo === static::INDIA ? $t : $t.'@'.($geo ?: 'any'); // a new country starts from page 1
        $open = array_values(array_filter(array_keys($terms), fn ($i) => ($pages[$pk($terms[$i])] ?? 1) !== null));
        if (! $open) {
            $st['done'] = true;
            static::save($c, $st);

            return "Campaign {$c->id}: search finished";
        }
        $i = $open[((int) ($st['turn'] ?? 0)) % count($open)];
        $term = $terms[$i];
        $res = $driver->findPeople($account, [
            'keywords' => $term, 'network' => $network, 'limit' => $want, 'geo' => $geo,
            'start_page' => (int) ($pages[$pk($term)] ?? 1), 'skip_ids' => $skip,
        ]);
        $st['turn'] = (int) ($st['turn'] ?? 0) + 1;
        $st['last_run_at'] = now()->toIso8601String();
        if (! ($res['ok'] ?? false)) {
            $st['message'] = 'Search failed: '.($res['error'] ?? 'no answer');
            static::save($c, $st);
            if (str_starts_with((string) ($res['error'] ?? ''), 'signed_out')) {
                $account->update(['status' => 'signed_out']);
            }

            return $st['message'];
        }

        $icp = IcpScorer::profile();
        $added = 0;
        foreach ($res['profiles'] ?? [] as $p) {
            $p = ContactStore::clean($p);
            $p['source'] = 'linkedin_search';
            // No list is set here: each campaign appears in Contacts under "Campaigns", counted
            // from its own leads. A person's own list is never changed by a campaign search.
            unset($p['contact_list_id']);
            $contact = ContactStore::upsert($p, $c->workspace_id, $icp);
            if ($contact->blocked || Dnc::blocks($contact)) {
                continue;
            }
            // Invitation-type campaigns skip people already connected; message campaigns need connections.
            if ($c->type !== 'message' && $contact->connection_status === 'connected') {
                continue;
            }
            if ($c->min_icp_score && $contact->icp_score < $c->min_icp_score) {
                continue;
            }
            $lead = CampaignLead::firstOrCreate(['campaign_id' => $c->id, 'contact_id' => $contact->id], ['status' => 'queued', 'next_action_at' => now()]);
            if ($lead->wasRecentlyCreated) {
                $added++;
            }
        }
        $pages[$pk($term)] = ($res['profiles'] ?? []) ? ($res['next_page'] ?? null) : null;
        $st['pages'] = $pages;
        $st['found'] = (int) ($st['found'] ?? 0) + $added;
        $allDone = ! array_filter($terms, fn ($t) => ($pages[$pk($t)] ?? 1) !== null);
        $st['done'] = $allDone || ($have + $added) >= $max;
        $st['message'] = $added ? "Found {$added} new people for “{$term}”." : (empty($res['profiles']) ? "LinkedIn found nobody for “{$term}”. Check the spelling." : "No new people for “{$term}” on this page.");
        static::save($c, $st);

        return "Campaign {$c->id}: ".$st['message'];
    }

    public const INDIA = '102713980';

    /** LinkedIn country id for the search: India unless another country (or "any") was picked. */
    public static function country(array $q): ?string
    {
        $city = (string) ($q['city_geo'] ?? '');
        if (trim((string) ($q['city'] ?? '')) !== '' && ctype_digit($city)) {
            return $city; // a city id already means "in that country"
        }
        $c = (string) ($q['country'] ?? '');
        if ($c === 'any') {
            return null;
        }

        return $c !== '' && ctype_digit($c) ? $c : static::INDIA;
    }

    /** [text to look up, country name, settings field] when a location id still has to be found. */
    protected static function needsLookup(array $q): ?array
    {
        $name = trim((string) ($q['country_name'] ?? ''));
        $city = trim((string) ($q['city'] ?? ''));
        if ($city !== '' && ! ctype_digit((string) ($q['city_geo'] ?? ''))) {

            return [$city, $name ?: 'India', 'city_geo'];
        }
        if ($name !== '' && ($q['country'] ?? '') !== 'any' && ! ctype_digit((string) ($q['country'] ?? ''))) {
            return [$name, '', 'country'];
        }

        return null;
    }

    protected static function save(Campaign $c, array $st): void
    {
        $settings = $c->fresh()->settings ?? [];
        $settings['lead_search_state'] = $st;
        $c->settings = $settings;
        $c->save();
    }
}
