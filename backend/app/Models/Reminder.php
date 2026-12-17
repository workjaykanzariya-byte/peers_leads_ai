<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Reminder extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return ['scheduled_for' => 'datetime'];
    }

    public function contact() { return $this->belongsTo(Contact::class); }
    public function conversation() { return $this->belongsTo(Conversation::class); }
}
