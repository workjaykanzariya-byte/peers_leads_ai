<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Campaign;
use App\Models\Contact;
use App\Models\EmailAccount;
use App\Models\LinkedinAccount;
use App\Services\Drivers\BrowserDriver;
use App\Services\Drivers\Drivers;
use App\Services\EmailSender;
use App\Services\Limits;
use App\Support\Ws;
use Illuminate\Http\Request;

/** LinkedIn accounts and email accounts (senders). */
class AccountController extends Controller
{
    protected function stats(LinkedinAccount $a): array
    {
        $monthStart = now()->startOfMonth();
        $acts = Activity::where('linkedin_account_id', $a->id)->where('created_at', '>=', $monthStart)
            ->whereIn('status', ['done', 'simulated'])
            ->selectRaw('type, count(*) as n')->groupBy('type')->pluck('n', 'type');

        return [
            'invitations' => (int) ($acts['invite'] ?? 0),
            'accepted' => (int) ($acts['accepted'] ?? 0),
            'pending' => \App\Models\ContactAccount::where('linkedin_account_id', $a->id)->where('status', 'pending')->count(),
            'messages' => (int) (($acts['message'] ?? 0) + ($acts['inmail'] ?? 0)),
            'replies' => (int) ($acts['reply'] ?? 0),
            'campaigns_running' => Campaign::where('linkedin_account_id', $a->id)->where('status', 'running')->count(),
            'contacts' => Contact::where('linkedin_account_id', $a->id)->count(),
            'connections' => \App\Models\ContactAccount::where('linkedin_account_id', $a->id)->where('status', 'connected')->count(),
        ];
    }

    protected function present(LinkedinAccount $a): array
    {
        return $a->load('knowledgeBase:id,name')->toArray() + [
            'stats' => $this->stats($a),
            'cooling_minutes' => $a->driver === 'browser' ? \App\Services\CampaignEngine::cooling($a) : 0,
            'usage' => Limits::usage($a),
            'effective_limits' => Limits::forAccount($a),
            'effective_hours' => Limits::hours($a),
            'in_working_hours' => Limits::inWorkingHours($a),
            'live' => $a->driver === 'browser' && Drivers::liveMode(),
            'task' => \App\Services\BackgroundTask::status($a),
        ];
    }

    public function index()
    {
        return LinkedinAccount::where('workspace_id', Ws::id())->orderBy('id')->get()->map(fn ($a) => $this->present($a));
    }

    public function show(LinkedinAccount $account)
    {
        // The sign-in window leaves last-login.json when the person finished signing in.
        if ($account->driver === 'browser') {
            $marker = BrowserDriver::sessionDir($account).DIRECTORY_SEPARATOR.'last-login.json';
            if (is_file($marker)) {
                $m = json_decode((string) @file_get_contents($marker), true);
                @unlink($marker);
                if (! empty($m['ok'])) {
                    $account->update(['status' => 'connected']);
                    if ((\Illuminate\Support\Facades\Cache::get('remote-login')['account_id'] ?? null) === $account->id) {
                        \Illuminate\Support\Facades\Cache::forget('remote-login');
                    }
                }
            }
        }

        return $this->present($account->fresh());
    }

    public function store(Request $r)
    {
        $data = $r->validate([
            'name' => 'required|string|max:120',
            'headline' => 'nullable|string|max:255',
            'profile_url' => 'nullable|url',
            'driver' => 'in:simulated,browser',
            'is_premium' => 'boolean',
            'has_sales_navigator' => 'boolean',
            'timezone' => 'nullable|string',
            'knowledge_base_id' => 'nullable|integer',
        ]);
        $data['workspace_id'] = Ws::id();
        $data['public_id'] = isset($data['profile_url']) ? trim(basename(parse_url($data['profile_url'], PHP_URL_PATH) ?? ''), '/') : null;
        $data['limits'] = Limits::DEFAULTS;
        $data['working_hours'] = Limits::HOURS;
        $data['status'] = ($data['driver'] ?? 'simulated') === 'browser' ? 'signed_out' : 'connected';
        $a = LinkedinAccount::create($data)->refresh();
        if ($a->driver === 'browser') {
            $a->update(['session_dir' => BrowserDriver::sessionDir($a)]);
        }

        return $this->present($a);
    }

    public function update(Request $r, LinkedinAccount $account)
    {
        $data = $r->validate([
            'name' => 'sometimes|string|max:120',
            'headline' => 'nullable|string|max:255',
            'profile_url' => 'nullable|url',
            'driver' => 'sometimes|in:simulated,browser',
            'status' => 'sometimes|in:connected,paused,expired,signed_out',
            'is_premium' => 'boolean',
            'has_sales_navigator' => 'boolean',
            'timezone' => 'sometimes|string',
            'knowledge_base_id' => 'nullable|integer',
            'limits' => 'sometimes|array',
            'working_hours' => 'sometimes|array',
        ]);
        if (isset($data['limits'])) {
            foreach (Limits::MAX as $k => $max) {
                if (isset($data['limits'][$k])) {
                    $data['limits'][$k] = max(0, min((int) $data['limits'][$k], $max));
                }
            }
            $data['limits'] = array_merge($account->limits ?? [], $data['limits']);
        }
        $account->update($data);

        return $this->present($account->fresh());
    }

    public function destroy(LinkedinAccount $account)
    {
        $account->delete();

        return ['ok' => true];
    }

    /** Latest picture of the remote sign-in window (see reconnect with remote=1). */
    public function remoteFrame(LinkedinAccount $account)
    {
        $s = $this->remoteSession($account);
        try {
            $res = \Illuminate\Support\Facades\Http::timeout(20)->get('http://127.0.0.1:'.BrowserDriver::REMOTE_PORT.'/frame', ['t' => $s['token']]);
        } catch (\Throwable $e) {
            // Still starting (first seconds) or already closed: free the slot once it is clearly gone.
            if (($s['started'] ?? 0) < time() - 180) {
                \Illuminate\Support\Facades\Cache::forget('remote-login');
            }

            return response()->json(['message' => 'The sign-in window is starting or has closed.'], 409);
        }
        if ($res->status() !== 200) {
            return response()->noContent();
        }

        return response($res->body(), 200, ['Content-Type' => 'image/jpeg', 'Cache-Control' => 'no-store']);
    }

    /** Clicks and key presses for the remote sign-in window, typed by the person themselves. */
    public function remoteInput(Request $r, LinkedinAccount $account)
    {
        $s = $this->remoteSession($account);
        $r->validate(['events' => 'required|array|max:50', 'events.*.type' => 'required|in:click,wheel,text,key']);
        $events = (array) $r->input('events'); // validate() keeps only the checked "type", which dropped the click spot and the typed text
        try {
            \Illuminate\Support\Facades\Http::timeout(10)->withBody(json_encode(array_map(fn ($e) => array_intersect_key($e, array_flip(['type', 'x', 'y', 'dy', 'text', 'key'])), $events)), 'application/json')
                ->post('http://127.0.0.1:'.BrowserDriver::REMOTE_PORT.'/input?t='.$s['token']);
        } catch (\Throwable $e) {
            return response()->json(['message' => 'The sign-in window has closed.'], 409);
        }

        return ['ok' => true];
    }

    /** Close button: stop the sign-in window so it doesn't hold the server's memory. */
    public function remoteClose(LinkedinAccount $account)
    {
        abort_unless((int) $account->workspace_id === (int) Ws::id(), 404);
        $s = \Illuminate\Support\Facades\Cache::get('remote-login');
        if ($s && $s['account_id'] === $account->id) {
            BrowserDriver::closeLogin();
            \Illuminate\Support\Facades\Cache::forget('remote-login');
        }

        return ['ok' => true];
    }

    protected function remoteSession(LinkedinAccount $account): array
    {
        abort_unless((int) $account->workspace_id === (int) Ws::id(), 404);
        $s = \Illuminate\Support\Facades\Cache::get('remote-login');
        abort_unless($s && $s['account_id'] === $account->id, 409, 'No sign-in window is open for this account.');

        return $s;
    }

    /** Reconnect: simulated accounts reconnect instantly; browser accounts open a sign-in window or check the session. */
    public function reconnect(Request $r, LinkedinAccount $account)
    {
        if ($account->driver !== 'browser') {
            $account->update(['status' => 'connected']);

            return ['ok' => true, 'status' => 'connected'];
        }
        if ($r->boolean('open_login') && ($r->boolean('remote') || PHP_OS_FAMILY !== 'Windows')) {
            // Signing in from another computer: run the window hidden here and show it inside the website.
            // Only one sign-in window at a time: a new one closes the previous one.
            $busy = \Illuminate\Support\Facades\Cache::get('remote-login');
            if ($busy && $busy['account_id'] !== $account->id) {
                BrowserDriver::closeLogin();
                \Illuminate\Support\Facades\Cache::forget('remote-login');
                $busy = null;
            }
            if (! $busy) {
                $token = bin2hex(random_bytes(24));
                \Illuminate\Support\Facades\Cache::put('remote-login', ['account_id' => $account->id, 'token' => $token, 'started' => time()], now()->addMinutes(11));
                BrowserDriver::openLogin($account, $token);
            }

            // The one-time key lets this signed-in person's page fetch the picture and send clicks straight to the
            // sign-in window (nginx /remote-view/), without starting PHP for every picture: much faster on the small server.
            return ['ok' => true, 'status' => $account->status, 'remote' => true, 'view_token' => \Illuminate\Support\Facades\Cache::get('remote-login')['token'] ?? null];
        }
        if ($r->boolean('open_login')) {
            BrowserDriver::openLogin($account);

            return ['ok' => true, 'status' => $account->status, 'message' => 'A browser window opened. Sign in to LinkedIn there, close it, then press "Check session".'];
        }
        $res = (new BrowserDriver())->checkSession($account);
        $err = (string) ($res['error'] ?? '');
        $notSignedIn = $err === 'Not signed in' || str_starts_with($err, 'signed_out');
        if (! ($res['ok'] ?? false) && ! $notSignedIn) {
            // The browser couldn't run (busy, sign-in window still open…): keep the current status.
            return ['ok' => false, 'status' => $account->status, 'error' => str_starts_with($err, 'busy') ? 'The browser for this account is busy. Close the sign-in window if it is open, then try again.' : $err];
        }
        $status = ($res['ok'] ?? false) ? 'connected' : 'signed_out';
        if ($status === 'connected' && $account->status !== 'connected') {
            // Fresh sign-in: the engine stays quiet for a while (see CampaignEngine::cooling).
            \Illuminate\Support\Facades\Cache::forever('account:'.$account->id.':signed_in_at', time());
        }
        $update = ['status' => $status];
        if (! empty($res['name'])) {
            $update['name'] = $res['name'];
        }
        if (! empty($res['headline'])) {
            $update['headline'] = $res['headline'];
        }
        if (! empty($res['profile_url'])) {
            $update['profile_url'] = $res['profile_url'];
        }
        if (isset($res['premium']) && is_bool($res['premium'])) {
            $update['is_premium'] = $res['premium']; // found on LinkedIn's "My Premium" page
        }
        $account->update($update);
        // A newly added account reads its connections by itself once its quiet period is over
        // (CampaignEngine::tickAccount), not straight after signing in.

        return ['ok' => $status === 'connected', 'status' => $status, 'error' => $res['error'] ?? null];
    }

    /* ---------- Email accounts ---------- */

    public function emailIndex()
    {
        return EmailAccount::where('workspace_id', Ws::id())->orderBy('id')->get()->map(fn ($m) => $m->toArray() + [
            'today_limit' => EmailSender::warmupLimit($m),
            'sent_today' => EmailSender::sentToday($m),
        ]);
    }

    public function emailStore(Request $r)
    {
        $data = $this->emailValidate($r);
        $data['workspace_id'] = Ws::id();
        $data['warmup_started_on'] = now()->toDateString();
        $m = EmailAccount::create($data)->refresh();
        $m->update(['domain_health' => EmailSender::domainHealth($m->email)]);

        return $m;
    }

    public function emailUpdate(Request $r, EmailAccount $mailbox)
    {
        $data = $this->emailValidate($r, true);
        if (empty($data['smtp_password'])) {
            unset($data['smtp_password']);
        }
        $mailbox->update($data);

        return $mailbox;
    }

    protected function emailValidate(Request $r, bool $update = false): array
    {
        $req = $update ? 'sometimes' : 'required';

        return $r->validate([
            'email' => "$req|email",
            'from_name' => 'nullable|string|max:120',
            'provider' => 'sometimes|in:gmail,outlook,smtp',
            'smtp_host' => 'nullable|string',
            'smtp_port' => 'nullable|integer',
            'smtp_username' => 'nullable|string',
            'smtp_password' => 'nullable|string',
            'smtp_encryption' => 'nullable|in:tls,ssl,none',
            'daily_limit' => 'sometimes|integer|min:5|max:200',
            'warmup_enabled' => 'boolean',
        ]);
    }

    public function emailDestroy(EmailAccount $mailbox)
    {
        $mailbox->delete();

        return ['ok' => true];
    }

    public function emailHealth(EmailAccount $mailbox)
    {
        $mailbox->update(['domain_health' => EmailSender::domainHealth($mailbox->email)]);

        return $mailbox;
    }

    public function emailTest(Request $r, EmailAccount $mailbox)
    {
        $to = $r->validate(['to' => 'required|email'])['to'];

        return EmailSender::send($mailbox, $to, 'Peers Leads test email', "This is a test from Peers Leads.\nIf you got this, the mailbox works.", true);
    }
}
