<?php

namespace App\Support;

use App\Models\Workspace;

/** Current workspace: the X-Workspace-Id header if the user may use it, else their first one. Same rule as Peers Leads. */
class Ws
{
    protected static ?int $forced = null;

    public static function force(?int $id): void
    {
        static::$forced = $id;
    }

    public static function id(): int
    {
        if (static::$forced) {
            return static::$forced;
        }
        $req = request();
        $user = $req?->user();
        $id = (int) ($req?->header('X-Workspace-Id') ?: 0);
        if ($id && $user && ($user->role === 'owner' || $user->workspaces()->where('workspaces.id', $id)->exists())) {
            return $id;
        }
        if ($user && $user->role !== 'owner') {
            $first = $user->workspaces()->orderBy('workspaces.id')->value('workspaces.id');
            if ($first) {
                return (int) $first;
            }
        }

        return (int) (Workspace::orderBy('id')->value('id') ?? 0);
    }
}
