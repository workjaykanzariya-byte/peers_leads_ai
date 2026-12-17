<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SignalPost extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return ['posted_at' => 'datetime'];
    }

    public function signal() { return $this->belongsTo(SocialSignal::class, 'social_signal_id'); }
    public function engagements() { return $this->hasMany(SignalEngagement::class); }
}
