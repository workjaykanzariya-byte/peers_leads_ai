<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SocialSignal extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return ['capture' => 'array', 'active' => 'boolean', 'last_run_at' => 'datetime'];
    }

    public function posts() { return $this->hasMany(SignalPost::class); }
}
