<?php

namespace App\Services\Drivers;

/** Generates clearly-marked sample profiles for Simulation mode. */
class DemoProfiles
{
    public static function make(int $n, string $seed = ''): array
    {
        $first = ['Aarav', 'Priya', 'Rohan', 'Ananya', 'Vikram', 'Neha', 'Karan', 'Isha', 'Arjun', 'Meera', 'Daniel', 'Sarah', 'Omar', 'Lena', 'Ravi', 'Sneha', 'Amit', 'Pooja', 'Rahul', 'Kavya', 'James', 'Fatima', 'Leo', 'Nisha'];
        $last = ['Shah', 'Patel', 'Mehta', 'Iyer', 'Gupta', 'Desai', 'Reddy', 'Kapoor', 'Joshi', 'Nair', 'Brown', 'Khan', 'Fischer', 'Silva', 'Verma', 'Rao', 'Malhotra', 'Bose'];
        $titles = ['Founder & CEO', 'Owner', 'Managing Director', 'CFO', 'Co-Founder', 'Director', 'Chief Executive Officer', 'Partner', 'Head of Sales', 'Marketing Manager', 'Software Engineer', 'President'];
        $industries = ['Information Technology', 'Consulting', 'Manufacturing', 'Financial Services', 'Real Estate', 'Healthcare', 'Retail', 'Logistics', 'Education'];
        $cities = ['Ahmedabad, Gujarat, India', 'Mumbai, Maharashtra, India', 'Bengaluru, Karnataka, India', 'Pune, India', 'Dubai, UAE', 'London, United Kingdom', 'Delhi, India', 'Surat, Gujarat, India', 'Singapore'];
        $suffix = ['Technologies', 'Solutions', 'Industries', 'Consulting', 'Ventures', 'Global', 'Labs', 'Enterprises'];
        $sizes = ['1-10', '11-50', '51-200', '201-500'];

        $out = [];
        for ($i = 0; $i < $n; $i++) {
            $f = $first[array_rand($first)];
            $l = $last[array_rand($last)];
            $title = $titles[array_rand($titles)];
            $company = $l.' '.$suffix[array_rand($suffix)];
            $slug = strtolower($f.'-'.$l.'-'.substr(md5($seed.$i.microtime()), 0, 6));
            $out[] = [
                'first_name' => $f,
                'last_name' => $l,
                'job_title' => $title,
                'headline' => "$title at $company",
                'company' => $company,
                'industry' => $industries[array_rand($industries)],
                'location' => $cities[array_rand($cities)],
                'company_size' => $sizes[array_rand($sizes)],
                'linkedin_url' => "https://www.linkedin.com/in/$slug/",
                'public_id' => $slug,
                'is_open_profile' => random_int(1, 100) <= 20,
                'is_premium' => random_int(1, 100) <= 25,
                'custom_fields' => ['demo' => true],
            ];
        }

        return $out;
    }
}
