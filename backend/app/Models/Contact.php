<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Contact extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return ['extra_phones' => 'array', 'tags' => 'array', 'custom_fields' => 'array', 'icp_reasons' => 'array', 'is_open_profile' => 'boolean', 'is_premium' => 'boolean', 'blocked' => 'boolean', 'invited_at' => 'datetime', 'connected_at' => 'datetime', 'last_contacted_at' => 'datetime'];
    }

    protected $appends = ['full_name'];
    public function getFullNameAttribute() { return trim(($this->first_name ?? '').' '.($this->last_name ?? '')); }
    public function list() { return $this->belongsTo(ContactList::class, 'contact_list_id'); }
    public function linkedinAccount() { return $this->belongsTo(LinkedinAccount::class); }
    public function campaignLeads() { return $this->hasMany(CampaignLead::class); }
    public function conversations() { return $this->hasMany(Conversation::class); }
    public function activities() { return $this->hasMany(Activity::class); }
    /** Per-account link: a person can be a connection of several of your LinkedIn accounts. */
    public function assignee() { return $this->belongsTo(User::class, 'assigned_to'); }
    public function accountLinks() { return $this->hasMany(ContactAccount::class); }

    public function linkAccount(int $accountId, string $status): void
    {
        $row = ContactAccount::firstOrNew(['contact_id' => $this->id, 'linkedin_account_id' => $accountId]);
        $row->status = $status;
        if ($status === 'connected' && ! $row->connected_at) {
            $row->connected_at = $this->connected_at ?? now();
        }
        $row->save();
    }
}
