<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SignalEngagement extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return [];
    }

    public function contact() { return $this->belongsTo(Contact::class); }
    public function post() { return $this->belongsTo(SignalPost::class, 'signal_post_id'); }
}
