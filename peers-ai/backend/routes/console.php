<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Peers AI dialer and clean-up, every minute (run with: php artisan schedule:work).
\Illuminate\Support\Facades\Schedule::command('ai:dialer')->everyMinute()->withoutOverlapping();
