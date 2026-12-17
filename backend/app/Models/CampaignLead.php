<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class CampaignLead extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return ['next_action_at' => 'datetime', 'invited_at' => 'datetime', 'accepted_at' => 'datetime', 'replied_at' => 'datetime', 'completed_at' => 'datetime'];
    }

    protected static function booted(): void
    {
        // A campaign given to a sales member hands each new lead to that member (unless someone already has it).
        static::created(function (CampaignLead $lead) {
            $to = Campaign::whereKey($lead->campaign_id)->value('assigned_to');
            if ($to) {
                \App\Support\Team::assign(Contact::whereKey($lead->contact_id)->whereNull('assigned_to')->pluck('id')->all(), $to);
            }
        });
    }

    public function campaign() { return $this->belongsTo(Campaign::class); }
    public function contact() { return $this->belongsTo(Contact::class); }
}
