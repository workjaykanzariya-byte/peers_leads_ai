<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Integration extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return ['config' => 'encrypted:array', 'enabled' => 'boolean', 'last_synced_at' => 'datetime'];
    }

    protected $hidden = ['config'];
}
