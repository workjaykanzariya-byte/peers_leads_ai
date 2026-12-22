<?php

namespace App\Services\Drivers;

use App\Models\Activity;
use App\Models\Contact;
use App\Models\LinkedinAccount;
use App\Support\NodeEnv;
use Illuminate\Support\Facades\Cache;
use Symfony\Component\Process\Process;

/**
 * Real LinkedIn driver. Runs automation/linkedin.mjs (Playwright + Chromium) with
 * a persistent browser profile per account that the user signs into themselves.
 * Only used when the account driver is "browser" AND Live mode is on.
 */
class BrowserDriver implements LinkedinDriver
{
    /** Local port of the remote sign-in view (127.0.0.1 only). */
    public const REMOTE_PORT = 8815;

    public function mode(): string
    {
        return 'done';
    }

    public static function script(): string
    {
        return base_path('../automation/linkedin.mjs');
    }

    public static function sessionDir(LinkedinAccount $a): string
    {
        return $a->session_dir ?: base_path('../automation/sessions/account-'.$a->id);
    }

    protected function run(LinkedinAccount $a, string $command, array $payload = [], int $timeout = 180): array
    {
        $payload['session_dir'] = static::sessionDir($a);
        $payload['headless'] = $payload['headless'] ?? true;
        $p = new Process(['node', static::script(), $command], base_path('../automation'), NodeEnv::get());
        $p->setInput(json_encode($payload));
        $p->setTimeout($timeout);
        // One browser at a time per account: a saved profile can't be opened twice.
        $lock = Cache::lock('browser:account:'.$a->id, $timeout + 60);
        try {
            $lock->block(min($timeout, 600));
        } catch (\Throwable $e) {
            return ['ok' => false, 'error' => 'busy: the browser for this account is in use, try again shortly'];
        }
        // And one LinkedIn job at a time across ALL accounts: two accounts never act at the same moment.
        // Long jobs (syncs) wait their turn; campaign steps give way and try again next minute.
        $global = Cache::lock('browser:any', $timeout + 60);
        try {
            $global->block($timeout >= 400 ? 600 : 25);
        } catch (\Throwable $e) {
            $lock->release();

            return ['ok' => false, 'error' => 'busy: another LinkedIn account is working right now, trying again shortly'];
        }
        try {
            $p->run();
        } catch (\Throwable $e) {
            return ['ok' => false, 'error' => 'Browser driver timed out or failed: '.$e->getMessage()];
        } finally {
            $global->release();
            $lock->release();
        }
        $out = trim($p->getOutput());
        $lines = array_filter(explode("\n", $out));
        $json = json_decode((string) end($lines), true);
        if (! is_array($json)) {
            return ['ok' => false, 'error' => trim($p->getErrorOutput()) ?: 'No response from browser driver'];
        }

        return $json;
    }

    protected function profile(Contact $c): array
    {
        return ['url' => $c->linkedin_url, 'first_name' => $c->first_name];
    }

    public function checkSession(LinkedinAccount $a): array
    {
        return $this->run($a, 'check', [], 90);
    }

    public function visit(LinkedinAccount $a, Contact $c): array
    {
        return $this->run($a, 'visit', $this->profile($c));
    }

    public function follow(LinkedinAccount $a, Contact $c): array
    {
        return $this->run($a, 'follow', $this->profile($c));
    }

    public function details(LinkedinAccount $a, Contact $c): array
    {
        // Connections: also open their Contact info (email and phone, when they share it on LinkedIn).
        return $this->run($a, 'details', $this->profile($c) + ['contact_info' => $c->connection_status === 'connected'], 240);
    }

    public function posts(LinkedinAccount $a, Contact $c, bool $debug = false): array
    {
        return $this->run($a, 'posts', $this->profile($c) + ['limit' => 5, 'debug' => $debug]);
    }

    public function like(LinkedinAccount $a, Contact $c): array
    {
        $r = $this->run($a, 'like', $this->profile($c));
        if (! ($r['ok'] ?? false) && ! empty($r['debug'])) {
            \Illuminate\Support\Facades\Log::info('like debug', $r['debug']);
        }

        return $r;
    }

    public function invite(LinkedinAccount $a, Contact $c, ?string $note): array
    {
        // Free LinkedIn accounts get only a few personalised notes a month: then send without a note
        // (the campaign's "If accepted" message still greets them).
        $key = 'notes_empty.account.'.$a->id;
        $skipNote = \App\Models\AppSetting::get($key) === now()->format('Y-m');
        $r = $this->run($a, 'invite', $this->profile($c) + ['note' => $skipNote ? null : $note, 'send_without_note_if_needed' => true]);
        // Remember for the rest of the month that LinkedIn gave no more personalised notes.
        if (! empty($r['note_skipped']) || (isset($r['notes_left']) && (int) $r['notes_left'] <= 1 && ! empty($r['note_sent']))) {
            \App\Models\AppSetting::put($key, now()->format('Y-m'));
        }

        return $r;
    }

    public function message(LinkedinAccount $a, Contact $c, string $body): array
    {
        return $this->run($a, 'message', $this->profile($c) + ['body' => $body]);
    }

    public function inmail(LinkedinAccount $a, Contact $c, ?string $subject, string $body): array
    {
        return $this->run($a, 'inmail', $this->profile($c) + ['subject' => $subject, 'body' => $body]);
    }

    public function withdraw(LinkedinAccount $a, Contact $c): array
    {
        return $this->run($a, 'withdraw', $this->profile($c));
    }

    public function poll(LinkedinAccount $a): array
    {
        $since = optional($a->last_synced_at)->toIso8601String();
        $pending = Contact::where('linkedin_account_id', $a->id)->where('connection_status', 'pending')
            ->get(['id', 'linkedin_url', 'public_id'])->toArray(); // every pending invite, not just the first 40
        // People who could be writing back: anyone contacted in the last 60 days.
        $watched = Contact::where('linkedin_account_id', $a->id)
            ->where(fn ($q) => $q->where('last_contacted_at', '>=', now()->subDays(60))->orWhere('connection_status', 'pending'))
            ->get(['id', 'first_name', 'last_name', 'public_id', 'linkedin_url']);
        $watch = $watched->map(fn ($c) => trim($c->first_name.' '.$c->last_name))->filter()->unique()->values()->all();
        $res = $this->run($a, 'poll', ['since' => $since, 'pending' => $pending, 'watch' => $watch], 400);
        if (! ($res['ok'] ?? false)) {
            return [];
        }
        $events = [];
        foreach ($res['accepted'] ?? [] as $id) {
            $events[] = ['type' => 'accepted', 'contact_id' => (int) $id];
        }
        $norm = fn ($s) => mb_strtolower(preg_replace('/\s+/u', ' ', trim((string) $s)));
        foreach ($res['replies'] ?? [] as $r) {
            $pid = mb_strtolower((string) ($r['public_id'] ?? ''));
            $contact = $watched->first(fn ($c) => $pid && mb_strtolower((string) $c->public_id) === $pid)
                ?? $watched->first(fn ($c) => ! empty($r['url']) && rtrim((string) $c->linkedin_url, '/') === rtrim($r['url'], '/'))
                ?? $watched->first(fn ($c) => $norm($c->first_name.' '.$c->last_name) === $norm($r['name'] ?? ''));
            if (! $contact) {
                continue;
            }
            // Only messages we haven't saved yet.
            $known = \App\Models\Message::where('direction', 'in')
                ->whereHas('conversation', fn ($q) => $q->where('contact_id', $contact->id))
                ->pluck('body')->map($norm)->all();
            foreach ($r['bodies'] ?? [$r['body'] ?? ''] as $body) {
                $k = $norm($body);
                if ($k === '' || in_array($k, $known, true)) {
                    continue;
                }
                $known[] = $k;
                $events[] = ['type' => 'reply', 'contact_id' => $contact->id, 'body' => trim($body)];
            }
        }
        $a->last_synced_at = now();
        $a->save();

        return $events;
    }

    public function search(LinkedinAccount $a, string $url, int $limit): array
    {
        $res = $this->run($a, 'search', ['url' => $url, 'limit' => $limit], 600);

        return $res['profiles'] ?? [];
    }

    public function connections(LinkedinAccount $a, int $limit): array
    {
        return $this->connectionsRaw($a, $limit)['profiles'] ?? [];
    }

    /** LinkedIn's location id for a place, picked in the search filters like a person would. */
    public function geo(LinkedinAccount $a, string $text, string $country = ''): array
    {
        return $this->run($a, 'geo', ['text' => $text, 'country' => $country], 180);
    }

    public function connectionsRaw(LinkedinAccount $a, int $limit): array
    {
        return $this->run($a, 'connections', ['limit' => $limit], 900);
    }

    /** People search by keywords or URL. Returns ['ok', 'profiles', 'next_page']. */
    public function findPeople(LinkedinAccount $a, array $q): array
    {
        return $this->run($a, 'search', array_filter($q, fn ($v) => $v !== null && $v !== ''), 900);
    }

    /** Opens the Connect dialog on a profile and closes it without sending (selector test). */
    public function messageDryRun(LinkedinAccount $a, string $url): array
    {
        return $this->run($a, 'message', ['url' => $url, 'body' => '', 'dry_run' => true]);
    }

    public function inviteDryRun(LinkedinAccount $a, string $url, ?string $note = null): array
    {
        return $this->run($a, 'invite', ['url' => $url, 'note' => $note, 'dry_run' => true]);
    }

    /** Stops any open sign-in window (Linux server; on Windows the person closes the window). */
    public static function closeLogin(): void
    {
        if (PHP_OS_FAMILY !== 'Windows') {
            exec('pkill -TERM -f "automation/linkedin.mjs login" 2>/dev/null');
            usleep(1500000);
        }
    }

    /** Opens a visible browser window so the user can sign in to LinkedIn themselves. */
    public static function openLogin(LinkedinAccount $a, ?string $remoteToken = null): void
    {
        $dir = static::sessionDir($a);
        if (! is_dir($dir)) {
            @mkdir($dir, 0777, true);
        }
        // With a remote token the window runs hidden on this PC and is shown inside the website (see automation/remote-view.mjs).
        $payload = base64_encode(json_encode(['session_dir' => $dir, 'headless' => false]
            + ($remoteToken ? ['remote' => true, 'remote_token' => $remoteToken, 'remote_port' => static::REMOTE_PORT] : [])));
        if (PHP_OS_FAMILY !== 'Windows') {
            static::closeLogin(); // a leftover sign-in window would hold the port and memory
            // Linux server: there is no screen, so the window always runs hidden and is shown inside the website.
            $env = collect(NodeEnv::get())->map(fn ($v, $k) => $k.'='.escapeshellarg($v))->implode(' ');
            exec('cd '.escapeshellarg(base_path('../automation')).' && '.$env.' nohup node '.escapeshellarg(static::script()).' login '.escapeshellarg($payload).' > '.escapeshellarg(storage_path('logs/login-window.log')).' 2>&1 &');

            return;
        }
        // Set the full Windows environment first (see NodeEnv), then start node detached.
        $sets = collect(NodeEnv::get())->map(fn ($v, $k) => 'set "'.$k.'='.$v.'"')->implode(' && ');
        $cmd = 'start "" /B node "'.static::script().'" login '.$payload;
        pclose(popen($sets.' && cd /d "'.base_path('../automation').'" && '.$cmd, 'r'));
    }
}
