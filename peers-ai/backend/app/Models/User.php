<?php

namespace App\Models;

use Illuminate\Foundation\Auth\User as Authenticatable;
use Laravel\Sanctum\HasApiTokens;

/** The shared Peers Leads user. Peers AI only reads it (and creates login tokens). */
class User extends Authenticatable
{
    use HasApiTokens;

    protected $table = 'users';

    protected $guarded = ['id'];

    protected $hidden = ['password', 'remember_token'];

    protected function casts(): array
    {
        return ['password' => 'hashed', 'active' => 'boolean'];
    }

    public function workspaces()
    {
        return $this->belongsToMany(Workspace::class, 'workspace_user');
    }

    public function canBuild(): bool
    {
        return in_array($this->role, ['owner', 'admin']);
    }
}
