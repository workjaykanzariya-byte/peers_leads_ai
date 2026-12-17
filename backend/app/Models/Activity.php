<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Activity extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return ['meta' => 'array'];
    }

    public function contact() { return $this->belongsTo(Contact::class); }
    public function campaign() { return $this->belongsTo(Campaign::class); }
}
