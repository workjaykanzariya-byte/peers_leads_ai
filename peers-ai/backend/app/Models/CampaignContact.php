<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class CampaignContact extends Model
{
    protected $table = 'ai_campaign_contacts';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'variables' => 'array',
            'next_attempt_at' => 'datetime',
        ];
    }

    public function campaign() { return $this->belongsTo(Campaign::class); }
    public function contact() { return $this->belongsTo(Contact::class); }
    public function lastCall() { return $this->belongsTo(Call::class, 'last_call_id'); }
}
