<?php

use App\Models\AppSetting;
use App\Services\CampaignEngine;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('leads:tick {--force}', function () {
    $engine = new CampaignEngine();
    $log = $engine->tick((bool) $this->option('force'));
    AppSetting::put('engine.last_tick', now()->toIso8601String());
    foreach ($log as $line) {
        $this->line($line);
    }
})->purpose('Run one pass of the Peers Leads campaign engine');

// Every 20 seconds, so the 45-120 second gap between LinkedIn actions is kept as set, not rounded up to the next full minute.
Schedule::command('leads:tick')->everyTwentySeconds()->withoutOverlapping(10);

Artisan::command('leads:qa {--disable}', function () {
    $email = 'qa@peersleads.test';
    if ($this->option('disable')) {
        \App\Models\User::where('email', $email)->update(['active' => false]);
        \App\Models\User::where('email', $email)->first()?->tokens()->delete();
        $this->info('QA account disabled.');

        return;
    }
    $ws = \App\Models\Workspace::firstOrCreate(['name' => 'My Workspace']);
    \App\Services\Seeder::baseline($ws);
    $pw = \Illuminate\Support\Str::password(16, symbols: false);
    $u = \App\Models\User::updateOrCreate(['email' => $email], ['name' => 'QA Tester', 'first_name' => 'QA', 'last_name' => 'Tester', 'role' => 'admin', 'password' => $pw, 'active' => true]);
    $u->workspaces()->syncWithoutDetaching([$ws->id]);
    file_put_contents(base_path('.qa-credentials'), json_encode(['email' => $email, 'password' => $pw]));
    $this->info('QA account ready, credentials in backend/.qa-credentials');
})->purpose('Create or disable the automated-test account');

Artisan::command('leads:browser-task {task} {account}', function () {
    $a = \App\Models\LinkedinAccount::findOrFail((int) $this->argument('account'));
    \App\Services\BackgroundTask::run($this->argument('task'), $a);
    $this->line(json_encode(\App\Services\BackgroundTask::status($a)));
})->purpose('Run a long LinkedIn read (sync_connections, import_search) for one account');
