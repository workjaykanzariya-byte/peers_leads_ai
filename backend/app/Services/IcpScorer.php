<?php

namespace App\Services;

use App\Models\AppSetting;
use App\Models\Contact;

/** Scores a contact 0-100 against the ICP profile saved in Settings → ICP. */
class IcpScorer
{
    public static function defaults(): array
    {
        return [
            'titles' => ['owner', 'founder', 'co-founder', 'ceo', 'chief executive', 'cfo', 'chief financial', 'managing director', 'president', 'partner', 'director', 'proprietor'],
            'seniority' => ['owner', 'founder', 'c-level', 'director'],
            'industries' => ['information technology', 'consulting', 'software', 'financial services', 'manufacturing'],
            'locations' => [],
            'company_sizes' => ['1-10', '11-50', '51-200'],
            'exclude' => ['student', 'intern', 'looking for', 'job seeker', 'open to work', 'recruiter'],
            'min_score' => 50,
        ];
    }

    public static function profile(): array
    {
        return array_merge(static::defaults(), AppSetting::get('icp.profile', []) ?? []);
    }

    public static function score(Contact $c, ?array $profile = null): array
    {
        $p = $profile ?? static::profile();
        $text = strtolower(implode(' ', array_filter([$c->job_title, $c->headline])));
        $score = 20;
        $reasons = [];

        $titleHit = null;
        foreach ($p['titles'] as $t) {
            $t = strtolower(trim($t));
            if ($t !== '' && preg_match('/\b'.preg_quote($t, '/').'\b/', $text)) {
                $titleHit = $t;
                break;
            }
        }
        if ($titleHit) {
            $score += 40;
            $reasons[] = "Title matches \"$titleHit\"";
        } elseif ($text !== '') {
            $reasons[] = 'Title not in target list';
        }

        $ind = strtolower((string) $c->industry.' '.$text);
        foreach ($p['industries'] as $i) {
            $i = strtolower(trim($i));
            if ($i !== '' && str_contains($ind, $i)) {
                $score += 15;
                $reasons[] = "Industry: $i";
                break;
            }
        }

        if (! empty($p['locations'])) {
            $loc = strtolower((string) $c->location);
            $hit = false;
            foreach ($p['locations'] as $l) {
                if ($l !== '' && str_contains($loc, strtolower(trim($l)))) {
                    $hit = true;
                    break;
                }
            }
            if ($hit) {
                $score += 15;
                $reasons[] = 'Location in target area';
            } else {
                $score -= 10;
                $reasons[] = 'Location outside target area';
            }
        } else {
            $score += 5;
        }

        if ($c->company_size && in_array($c->company_size, $p['company_sizes'] ?? [])) {
            $score += 10;
            $reasons[] = "Company size {$c->company_size}";
        }
        if ($c->company) {
            $score += 5;
        }
        if ($c->is_open_profile) {
            $score += 5;
            $reasons[] = 'Open profile (free InMail)';
        }

        foreach ($p['exclude'] as $x) {
            $x = strtolower(trim($x));
            if ($x !== '' && str_contains($text, $x)) {
                $score -= 50;
                $reasons[] = "Excluded word \"$x\"";
                break;
            }
        }

        $score = max(0, min(100, $score));

        return ['score' => $score, 'reasons' => $reasons];
    }

    public static function apply(Contact $c, ?array $profile = null): Contact
    {
        $r = static::score($c, $profile);
        $c->icp_score = $r['score'];
        $c->icp_reasons = $r['reasons'];
        $c->save();

        return $c;
    }
}
