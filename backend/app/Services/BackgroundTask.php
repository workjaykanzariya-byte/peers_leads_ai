<?php

namespace App\Services;

use App\Models\AppSetting;
use App\Models\Contact;
use App\Models\LinkedinAccount;
use App\Services\Drivers\BrowserDriver;
use App\Support\NodeEnv;

/**
 * Long LinkedIn reads (sync connections, search import) run in a separate
 * `php artisan leads:browser-task` process so the web server stays responsive.
 * Progress is kept in app_settings under "task.account.{id}".
 */
class BackgroundTask
{
    public static function key(LinkedinAccount $a): string
    {
        return 'task.account.'.$a->id;
    }

    public static function status(LinkedinAccount $a): ?array
    {
        return AppSetting::get(static::key($a));
    }

    public static function set(LinkedinAccount $a, array $state): void
    {
        AppSetting::put(static::key($a), $state + ['at' => now()->toIso8601String()]);
    }

    public static function start(LinkedinAccount $a, string $task, array $payload): void
    {
        $cur = static::status($a);
        // A brand-new account has no task yet ($cur is null): only read it when one is running.
        if (($cur['status'] ?? null) === 'running' && now()->diffInMinutes($cur['at'] ?? now(), true) < 15) {
            abort(409, 'This account is already busy with "'.str_replace('_', ' ', $cur['task'] ?? 'another task').'". Try again in a minute.');
        }
        static::set($a, ['task' => $task, 'status' => 'running', 'message' => 'Working on LinkedIn…']);
        $file = storage_path('app/task-'.$a->id.'.json');
        file_put_contents($file, json_encode($payload));
        if (PHP_OS_FAMILY !== 'Windows') {
            // Linux server: php-fpm's own binary can't run artisan, so use the command-line php.
            $env = collect(NodeEnv::get())->map(fn ($v, $k) => $k.'='.escapeshellarg($v))->implode(' ');
            exec('cd '.escapeshellarg(base_path()).' && '.$env.' nohup php artisan leads:browser-task '.escapeshellarg($task).' '.(int) $a->id.' > '.escapeshellarg(storage_path('logs/browser-task.log')).' 2>&1 &');

            return;
        }
        $php = PHP_BINARY ?: 'php';
        $sets = collect(NodeEnv::get())->map(fn ($v, $k) => 'set "'.$k.'='.$v.'"')->implode(' && ');
        $cmd = 'start "" /B "'.$php.'" artisan leads:browser-task '.$task.' '.$a->id.' > "'.storage_path('logs/browser-task.log').'" 2>&1';
        pclose(popen($sets.' && cd /d "'.base_path().'" && '.$cmd, 'r'));
    }

    /** Executed inside the artisan command. */
    public static function run(string $task, LinkedinAccount $a): void
    {
        $file = storage_path('app/task-'.$a->id.'.json');
        $payload = is_file($file) ? json_decode(file_get_contents($file), true) : [];
        $ws = (int) ($payload['workspace_id'] ?? $a->workspace_id);
        $driver = new BrowserDriver();
        try {
            if ($task === 'sync_connections') {
                $res = $driver->connectionsRaw($a, (int) ($payload['limit'] ?? 1000));
                if (! ($res['ok'] ?? false)) {
                    throw new \RuntimeException($res['error'] ?? 'LinkedIn did not answer');
                }
                $n = static::saveConnections($a, $res['profiles'] ?? [], $ws);
                $a->update(['last_synced_at' => now()]);
                static::set($a, ['task' => $task, 'status' => 'done', 'count' => $n, 'message' => "Synced {$n} real connections".(isset($res['total']) ? " (LinkedIn shows {$res['total']})" : '').'.']);
            } elseif ($task === 'refresh_details') {
                // Photos, Contact info (1st-degree) and company details, one profile at a time.
                $q = Contact::where('workspace_id', $ws)->whereNotNull('linkedin_url')->where('blocked', false);
                // Without a choice: everyone without a photo, and connections whose email and phone were never read.
                ! empty($payload['ids']) ? $q->whereIn('id', $payload['ids']) : $q->where(fn ($w) => $w->whereNull('avatar_url')
                    ->orWhere(fn ($x) => $x->where('connection_status', 'connected')->whereRaw("not coalesce(jsonb_exists(custom_fields, 'linkedin_contact_info'), false)")));
                $list = $q->orderByRaw("connection_status = 'connected' desc")->orderBy('id', 'desc')->limit((int) ($payload['limit'] ?? 200))->get();
                $done = 0;
                foreach ($list as $i => $c) {
                    static::set($a, ['task' => $task, 'status' => 'running', 'message' => 'Updating '.($i + 1).' of '.$list->count().': '.$c->full_name]);
                    $r = $driver->details($a, $c);
                    if (str_starts_with((string) ($r['error'] ?? ''), 'busy')) {
                        sleep(20);
                        $r = $driver->details($a, $c);
                    }
                    if ($r['ok'] ?? false) {
                        ProfileDetails::apply($c, $r);
                        $done++;
                    } elseif (str_starts_with((string) ($r['error'] ?? ''), 'signed_out')) {
                        throw new \RuntimeException($r['error']);
                    }
                }
                static::set($a, ['task' => $task, 'status' => 'done', 'count' => $done, 'message' => "Updated photos and details for {$done} people."]);
            } elseif ($task === 'import_search') {
                $res = $driver->findPeople($a, ['url' => $payload['url'] ?? null, 'keywords' => $payload['keywords'] ?? null, 'limit' => (int) ($payload['limit'] ?? 25)]);
                if (! ($res['ok'] ?? false)) {
                    throw new \RuntimeException($res['error'] ?? 'LinkedIn did not answer');
                }
                $source = str_contains((string) ($payload['url'] ?? ''), '/sales/') ? 'sales_navigator' : 'linkedin_search';
                $n = 0;
                $icp = IcpScorer::profile();
                foreach ($res['profiles'] ?? [] as $p) {
                    $p = ContactStore::clean($p);
                    $p['source'] = $source;
                    $p['contact_list_id'] = $payload['list_id'] ?? null;
                    $p['tags'] = $payload['tags'] ?? [];
                    ContactStore::upsert($p, $ws, $icp);
                    $n++;
                }
                static::set($a, ['task' => $task, 'status' => 'done', 'count' => $n, 'message' => "Imported {$n} real people from LinkedIn search."]);
            }
        } catch (\Throwable $e) {
            $msg = $e->getMessage();
            if (str_starts_with($msg, 'signed_out')) {
                $a->update(['status' => 'signed_out']);
                $msg = 'LinkedIn signed you out. Open the sign-in window again from LinkedIn accounts.';
            }
            static::set($a, ['task' => $task, 'status' => 'error', 'message' => $msg]);
        }
        @unlink($file);
    }

    public static function saveConnections(LinkedinAccount $a, array $profiles, int $ws): int
    {
        $icp = IcpScorer::profile();
        $n = 0;
        foreach ($profiles as $p) {
            $p = ContactStore::clean($p);
            $p['source'] = $p['source'] ?? 'connections';
            $c = ContactStore::upsert($p, $ws, $icp);
            $c->linkAccount($a->id, 'connected');
            // The person's main account stays the one that found them first (a mutual connection
            // of two of your accounts is not moved from one to the other).
            if (! $c->linkedin_account_id || (int) $c->linkedin_account_id === $a->id) {
                $c->update(['connection_status' => 'connected', 'connected_at' => $c->connected_at ?? now(), 'linkedin_account_id' => $a->id]);
            }
            $n++;
        }

        return $n;
    }
}
