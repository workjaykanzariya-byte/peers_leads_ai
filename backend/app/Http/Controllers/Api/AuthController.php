<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Models\Workspace;
use App\Services\Seeder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    public function setupStatus()
    {
        return ['needs_setup' => User::where('email', 'not like', '%@peersleads.test')->count() === 0];
    }

    /** First run: create the owner account and the default workspace. */
    public function setup(Request $r)
    {
        abort_if(User::where('email', 'not like', '%@peersleads.test')->exists(), 403, 'Setup already done');
        $data = $r->validate([
            'first_name' => 'required|string|max:80',
            'last_name' => 'nullable|string|max:80',
            'email' => 'required|email',
            'password' => 'required|string|min:8',
            'company' => 'nullable|string|max:120',
        ]);
        $user = User::create([
            'name' => trim($data['first_name'].' '.($data['last_name'] ?? '')),
            'first_name' => $data['first_name'],
            'last_name' => $data['last_name'] ?? null,
            'email' => strtolower($data['email']),
            'password' => $data['password'],
            'role' => 'owner',
        ]);
        $ws = Workspace::firstOrCreate(['name' => 'My Workspace']);
        $ws->id && $user->workspaces()->syncWithoutDetaching([$ws->id]);
        Seeder::baseline($ws, $data['company'] ?? null);

        return ['token' => $user->createToken('web')->plainTextToken, 'user' => $user];
    }

    public function login(Request $r)
    {
        $data = $r->validate(['email' => 'required|email', 'password' => 'required']);
        $user = User::where('email', strtolower($data['email']))->first();
        if (! $user || ! Hash::check($data['password'], $user->password) || ! $user->active) {
            throw ValidationException::withMessages(['email' => 'Email or password is wrong.']);
        }

        return ['token' => $user->createToken('web')->plainTextToken, 'user' => $user];
    }

    public function logout(Request $r)
    {
        $r->user()->currentAccessToken()?->delete();

        return ['ok' => true];
    }

    public function me(Request $r)
    {
        $u = $r->user();
        $workspaces = $u->role === 'owner' ? Workspace::orderBy('id')->get() : $u->workspaces()->orderBy('workspaces.id')->get();

        return ['user' => $u, 'workspaces' => $workspaces];
    }

    public function updateProfile(Request $r)
    {
        $u = $r->user();
        $data = $r->validate([
            'first_name' => 'sometimes|string|max:80',
            'last_name' => 'nullable|string|max:80',
            'phone' => 'nullable|string|max:30',
            'theme' => 'sometimes|in:light,dark,system',
        ]);
        $u->fill($data);
        $u->name = trim(($u->first_name ?? '').' '.($u->last_name ?? ''));
        $u->save();

        return $u;
    }

    public function changePassword(Request $r)
    {
        $data = $r->validate(['current_password' => 'required', 'password' => 'required|min:8']);
        if (! Hash::check($data['current_password'], $r->user()->password)) {
            throw ValidationException::withMessages(['current_password' => 'Current password is wrong.']);
        }
        $r->user()->update(['password' => $data['password']]);

        return ['ok' => true];
    }

    public function tokens(Request $r)
    {
        return $r->user()->tokens()->where('name', '!=', 'web')->get(['id', 'name', 'last_used_at', 'created_at']);
    }

    public function createToken(Request $r)
    {
        $data = $r->validate(['name' => 'required|string|max:60']);
        abort_if($data['name'] === 'web', 422, 'Pick another name');

        return ['token' => $r->user()->createToken($data['name'])->plainTextToken];
    }

    public function deleteToken(Request $r, int $id)
    {
        $r->user()->tokens()->where('id', $id)->delete();

        return ['ok' => true];
    }
}
