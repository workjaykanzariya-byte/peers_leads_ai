<?php

namespace App\Http\Middleware;

use App\Models\Contact;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\Reminder;
use App\Support\Team;
use Closure;
use Illuminate\Http\Request;

/**
 * Sales team members can only use the screens they need for their own leads.
 * Everything else (LinkedIn accounts, campaigns setup, settings, team, imports, exports) is refused here,
 * on the server, whatever the screen shows.
 */
class MemberAccess
{
    /** "METHOD uri" a member may call. Records in the URL are checked below. */
    public const ALLOWED = [
        'GET me', 'PUT me', 'PUT me/password', 'POST logout',
        'GET dashboard', 'GET team/me',
        'GET contacts', 'GET contacts/tags', 'GET contacts/list-counts', 'GET lists',
        'GET contacts/{contact}', 'PUT contacts/{contact}',
        'GET campaigns',
        'GET inbox', 'GET inbox/counts',
        'GET conversations/{conversation}', 'PUT conversations/{conversation}',
        'POST conversations/{conversation}/reply', 'POST conversations/{conversation}/regenerate', 'POST conversations/{conversation}/move',
        'POST messages/{message}/approve', 'POST messages/{message}/reject',
        'GET pipeline/boards', 'GET pipeline/boards/{board}',
        'GET reminders', 'POST reminders', 'PUT reminders/{reminder}', 'DELETE reminders/{reminder}',
        'GET templates',
    ];

    public function handle(Request $request, Closure $next)
    {
        $user = $request->user();
        if (! Team::restricted($user) || ! $request->route()) {
            return $next($request);
        }
        $uri = preg_replace('#^api/#', '', $request->route()->uri());
        $method = $request->method() === 'HEAD' ? 'GET' : $request->method();
        abort_unless(in_array($method.' '.$uri, self::ALLOWED, true), 403, 'Ask your admin: this part of Peers Leads is not open to sales team members.');

        foreach ($request->route()->parameters() as $p) {
            $ok = match (true) {
                $p instanceof Contact => Team::canSeeContact($user, $p),
                $p instanceof Conversation => Team::canSeeConversation($user, $p),
                $p instanceof Message => $p->conversation && Team::canSeeConversation($user, $p->conversation),
                $p instanceof Reminder => (int) $p->user_id === (int) $user->id
                    || ($p->contact_id && Team::canSeeContact($user, Contact::find($p->contact_id) ?? new Contact())),
                default => true,
            };
            abort_unless($ok, 403, 'This lead is not assigned to you.');
        }

        return $next($request);
    }
}
