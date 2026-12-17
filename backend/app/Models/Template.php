<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Template extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return ['sequence' => 'array', 'is_library' => 'boolean'];
    }

}
