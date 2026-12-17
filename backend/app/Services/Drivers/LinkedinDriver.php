<?php

namespace App\Services\Drivers;

use App\Models\Contact;
use App\Models\LinkedinAccount;

interface LinkedinDriver
{
    /** 'simulated' or 'done' – stored on every activity row. */
    public function mode(): string;

    public function checkSession(LinkedinAccount $a): array;

    public function visit(LinkedinAccount $a, Contact $c): array;

    public function follow(LinkedinAccount $a, Contact $c): array;

    public function like(LinkedinAccount $a, Contact $c): array;

    public function invite(LinkedinAccount $a, Contact $c, ?string $note): array;

    public function message(LinkedinAccount $a, Contact $c, string $body): array;

    public function inmail(LinkedinAccount $a, Contact $c, ?string $subject, string $body): array;

    public function withdraw(LinkedinAccount $a, Contact $c): array;

    /** Returns new events: [['type'=>'accepted','contact_id'=>1], ['type'=>'reply','contact_id'=>1,'body'=>'...']] */
    public function poll(LinkedinAccount $a): array;

    /** Returns profiles found for a LinkedIn / Sales Navigator search URL. */
    public function search(LinkedinAccount $a, string $url, int $limit): array;

    /** People search by keywords (or a URL): ['ok'=>bool, 'profiles'=>[], 'next_page'=>?int]. */
    public function findPeople(LinkedinAccount $a, array $q): array;

    /** Returns the account's 1st-degree connections as profile arrays. */
    public function connections(LinkedinAccount $a, int $limit): array;
}
