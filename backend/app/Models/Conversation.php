<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Conversation extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return ['tags' => 'array', 'unread' => 'boolean', 'archived' => 'boolean', 'hot' => 'boolean', 'last_message_at' => 'datetime'];
    }

    /**
     * The one chat with this person on this LinkedIn account. A chat whose account was removed
     * (for example the account was signed in again as a new account) is reused, not duplicated.
     */
    public static function forContact(Contact $contact, LinkedinAccount $account, string $channel, ?int $campaignId): self
    {
        $base = static::where('contact_id', $contact->id)->where('channel', $channel);
        $conv = (clone $base)->where('linkedin_account_id', $account->id)->orderBy('id')->first()
            ?? (clone $base)->where(fn ($q) => $q->whereNull('linkedin_account_id')
                ->orWhereNotIn('linkedin_account_id', LinkedinAccount::query()->select('id')))->orderByDesc('last_message_at')->first();
        if ($conv) {
            if ($conv->linkedin_account_id !== $account->id) {
                $conv->update(['linkedin_account_id' => $account->id]);
            }

            return $conv;
        }

        return static::create(['contact_id' => $contact->id, 'channel' => $channel, 'linkedin_account_id' => $account->id,
            'workspace_id' => $contact->workspace_id, 'campaign_id' => $campaignId, 'assigned_to' => $contact->assigned_to]);
    }

    public function contact() { return $this->belongsTo(Contact::class); }
    public function messages() { return $this->hasMany(Message::class)->orderBy('created_at'); }
    public function lastMessage() { return $this->hasOne(Message::class)->latestOfMany(); }
    public function campaign() { return $this->belongsTo(Campaign::class); }
    public function linkedinAccount() { return $this->belongsTo(LinkedinAccount::class); }
    public function assignee() { return $this->belongsTo(User::class, 'assigned_to'); }
    public function stage() { return $this->belongsTo(PipelineStage::class, 'pipeline_stage_id'); }
}
