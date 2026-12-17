<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Campaign extends Model
{
    protected $table = 'ai_campaigns';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'settings' => 'array',
            'starts_at' => 'datetime',
        ];
    }

    public function agent() { return $this->belongsTo(Agent::class); }
    public function phoneNumber() { return $this->belongsTo(PhoneNumber::class); }
    public function contacts() { return $this->hasMany(CampaignContact::class); }
}
