<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Folder extends Model
{
    protected $table = 'ai_folders';

    protected $guarded = ['id'];

    public function agents() { return $this->hasMany(Agent::class); }
}
