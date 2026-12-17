<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Conf;
use App\Support\Ws;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

/** Same accounts as Peers Leads (shared users table). */
class AuthController extends Controller
{
    public function login(Request $r)
    {
        $d = $r->validate(['email' => 'required|email', 'password' => 'required']);
        $u = User::where('email', strtolower($d['email']))->first();
        if (! $u || ! Hash::check($d['password'], $u->password) || ! $u->active) {
            throw ValidationException::withMessages(['email' => 'Email or password is wrong.']);
        }

        return ['token' => $u->createToken('web')->plainTextToken, 'user' => $u];
    }

    public function me(Request $r)
    {
        $u = $r->user();

        $workspaces = $u->role === 'owner' ? \App\Models\Workspace::orderBy('id')->get() : $u->workspaces()->orderBy('workspaces.id')->get();

        return ['user' => $u, 'workspaces' => $workspaces, 'workspace_id' => Ws::id(), 'can_build' => $u->canBuild()];
    }

    public function logout(Request $r)
    {
        $r->user()->currentAccessToken()?->delete();

        return ['ok' => true];
    }

    public function apps()
    {
        return [
            ['key' => 'leads', 'name' => 'Peers Leads', 'about' => 'LinkedIn outreach', 'url' => env('PEERS_LEADS_URL', 'http://127.0.0.1:5180')],
            ['key' => 'ai', 'name' => 'Peers AI', 'about' => 'AI voice and chat agents', 'url' => env('APP_FRONTEND_URL', 'http://127.0.0.1:5181')],
        ];
    }
}
