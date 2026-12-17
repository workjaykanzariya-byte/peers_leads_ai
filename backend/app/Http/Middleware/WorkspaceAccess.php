<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;

/** Members and admins can only touch records of workspaces they belong to. */
class WorkspaceAccess
{
    public function handle(Request $request, Closure $next)
    {
        $user = $request->user();
        if ($user && $user->role !== 'owner' && $request->route()) {
            $allowed = $user->workspaces()->pluck('workspaces.id')->all();
            foreach ($request->route()->parameters() as $param) {
                if ($param instanceof Model) {
                    $ws = $param->getAttribute('workspace_id')
                        ?? $param->campaign?->workspace_id
                        ?? $param->conversation?->workspace_id
                        ?? $param->board?->workspace_id
                        ?? null;
                    if ($ws && ! in_array($ws, $allowed)) {
                        abort(403, 'You do not have access to this workspace.');
                    }
                }
            }
        }
        if ($user && ! $user->active) {
            abort(403, 'Your account is disabled.');
        }

        return $next($request);
    }
}
