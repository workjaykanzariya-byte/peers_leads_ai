<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class EmailAccount extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return ['smtp_password' => 'encrypted', 'domain_health' => 'array', 'warmup_enabled' => 'boolean', 'warmup_started_on' => 'date'];
    }

    protected $hidden = ['smtp_password'];
}
