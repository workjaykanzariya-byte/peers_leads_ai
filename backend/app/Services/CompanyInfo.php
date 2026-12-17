<?php

namespace App\Services;

use App\Models\Contact;

/** Company details read from the LinkedIn company page (website, size, industry, HQ, founded, specialties, phone). */
class CompanyInfo
{
    /** Contact columns the company fills when they are empty. */
    public static function contactFields(?array $co): array
    {
        if (! $co || empty($co['name'])) {
            return [];
        }

        return array_filter([
            'company' => $co['name'],
            'website' => $co['website'] ?? null,
            'industry' => $co['industry'] ?? null,
            'company_size' => $co['size'] ?? null,
        ]);
    }

    public static function attach(Contact $c, ?array $co): void
    {
        if (! $co || empty($co['name'])) {
            return;
        }
        $keep = array_intersect_key($co, array_flip(['name', 'linkedin_url', 'website', 'tagline', 'about', 'industry', 'size', 'employees_on_linkedin', 'specialties', 'founded', 'headquarters', 'phone', 'logo']));
        $keep['read_at'] = now()->toDateTimeString();
        $custom = $c->custom_fields ?? [];
        $custom['company'] = $keep;
        $c->custom_fields = $custom;
        foreach (['website' => 'website', 'industry' => 'industry', 'company_size' => 'size'] as $col => $k) {
            if (empty($c->{$col}) && ! empty($co[$k])) {
                $c->{$col} = $co[$k];
            }
        }
        $c->save();
    }
}
