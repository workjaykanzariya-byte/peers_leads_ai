<?php
// Demo database only: give sample people photos, Business Development titles, email/phone, company details and recent posts.
if (DB::connection()->getDatabaseName() !== 'peers_leads_demo') { echo "wrong db\n"; return; }
$female = ['Priya','Ananya','Neha','Isha','Meera','Sarah','Lena','Sneha','Pooja','Kavya','Fatima','Nisha'];
$titles = ['Business Development Manager','Business Development Manager','Head of Business Development','Business Development Executive','Senior Business Development Manager','Director, Business Development','VP Business Development'];
$about = [
  'Information Technology' => 'We build custom software, cloud and mobile products for growing businesses across India and the Middle East.',
  'Consulting' => 'Management and growth consulting for SMEs: strategy, operations and go-to-market support.',
  'Manufacturing' => 'Precision components and contract manufacturing for automotive and industrial clients worldwide.',
  'Financial Services' => 'Advisory, accounting and wealth services for founders and family businesses.',
  'Real Estate' => 'Commercial and residential projects with a focus on quality construction and on-time delivery.',
  'Healthcare' => 'Diagnostics and healthcare services with a growing network of clinics.',
  'Retail' => 'Omnichannel retail brand serving customers through stores and online.',
  'Logistics' => 'Freight forwarding, warehousing and last-mile delivery across India.',
  'Education' => 'Skill development and corporate training programs for working professionals.',
];
$spec = ['Information Technology'=>['Custom software','Cloud','Mobile apps','AI/ML','ERP'],'Consulting'=>['Strategy','Growth','Operations','Market entry'],'Manufacturing'=>['CNC machining','Export','Quality systems','OEM supply'],'Financial Services'=>['Tax advisory','Audit','Wealth management'],'Real Estate'=>['Commercial','Residential','Project management'],'Healthcare'=>['Diagnostics','Clinics','Telehealth'],'Retail'=>['E-commerce','Stores','Private label'],'Logistics'=>['Freight','Warehousing','Last mile'],'Education'=>['Corporate training','Upskilling','E-learning']];
$used = ['men'=>[], 'women'=>[]];
foreach (App\Models\Contact::whereNull('avatar_url')->get() as $c) {
    $g = in_array($c->first_name, $female) ? 'women' : 'men';
    do { $n = random_int(1, 90); } while (in_array($n, $used[$g]) && count($used[$g]) < 85);
    $used[$g][] = $n;
    $ind = $c->industry ?: 'Information Technology';
    $title = $titles[array_rand($titles)];
    $dom = strtolower(preg_replace('/[^a-z]/i', '', $c->company)).'.com';
    $email = strtolower($c->first_name.'.'.$c->last_name).'@'.$dom;
    $phone = '+91 9'.random_int(1000, 9999).' '.random_int(10000, 99999);
    $hasContact = random_int(1, 100) <= 70;
    $custom = $c->custom_fields ?? [];
    unset($custom['demo']);
    $city = explode(',', (string) $c->location)[0] ?: 'Ahmedabad';
    $custom['company'] = [
        'name' => $c->company, 'website' => 'https://www.'.$dom, 'tagline' => $c->company.' · '.$ind,
        'about' => $about[$ind] ?? $about['Information Technology'], 'industry' => $ind, 'size' => $c->company_size ?: '51-200',
        'employees_on_linkedin' => random_int(12, 240), 'specialties' => $spec[$ind] ?? ['Services'], 'founded' => random_int(1998, 2019),
        'headquarters' => trim($city).', India', 'phone' => '+91 79 '.random_int(2000, 4999).' '.random_int(1000, 9999),
        'linkedin_url' => 'https://www.linkedin.com/company/'.strtolower(preg_replace('/[^a-z]/i', '-', $c->company)).'/', 'read_at' => now()->toDateTimeString(),
    ];
    if ($hasContact) $custom['linkedin_contact_info'] = ['emails' => [$email], 'phones' => [$phone], 'read_at' => now()->toDateTimeString()];
    $custom['linkedin_posts'] = ['fetched_at' => now()->toIso8601String(), 'posts' => [
        ['text' => "Proud of our team at {$c->company}! We just closed our biggest quarter yet. Grateful to every client and partner who trusted us. 🚀", 'time' => '2d', 'liked' => false, 'images' => [], 'author' => $c->first_name.' '.$c->last_name],
        ['text' => "Looking to connect with founders and business leaders in {$city} who are exploring new markets. Happy to share what has worked for us.", 'time' => '1w', 'liked' => false, 'images' => [], 'author' => $c->first_name.' '.$c->last_name],
    ]];
    $c->fill([
        'avatar_url' => "https://randomuser.me/api/portraits/{$g}/{$n}.jpg",
        'job_title' => $title, 'headline' => "$title at {$c->company} | Partnerships & Growth",
        'website' => 'https://www.'.$dom,
        'email' => $hasContact ? $email : $c->email, 'email_status' => $hasContact ? 'linkedin' : $c->email_status,
        'phone' => $hasContact && random_int(1, 100) <= 75 ? $phone : $c->phone,
        'custom_fields' => $custom,
    ])->save();
}
echo App\Models\Contact::whereNotNull('avatar_url')->count()."\n";
