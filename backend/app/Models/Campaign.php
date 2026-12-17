<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Campaign extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return ['steps' => 'array', 'schedule' => 'array', 'settings' => 'array', 'started_at' => 'datetime', 'completed_at' => 'datetime'];
    }

    public function linkedinAccount() { return $this->belongsTo(LinkedinAccount::class); }
    public function emailAccount() { return $this->belongsTo(EmailAccount::class); }
    public function leads() { return $this->hasMany(CampaignLead::class); }
    public function activities() { return $this->hasMany(Activity::class); }
}
