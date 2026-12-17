<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;

/** Active owners and admins only; records must belong to the current workspace. */
class AiAccess
{
    public function handle(Request $request, Closure $next)
    {
        $u = $request->user();
        abort_if(! $u || ! $u->active, 403, 'Your account is disabled.');
        abort_if(! $u->canBuild(), 403, 'Ask your admin: Peers AI is open to owners and admins.');
        $ws = \App\Support\Ws::id();
        foreach ($request->route()?->parameters() ?? [] as $p) {
            if ($p instanceof Model) {
                $pws = $p->getAttribute('workspace_id') ?? $p->knowledgeBase?->workspace_id ?? $p->campaign?->workspace_id ?? null;
                abort_if($pws && (int) $pws !== $ws, 404);
            }
        }

        return $next($request);
    }
}
