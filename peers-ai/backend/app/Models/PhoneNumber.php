<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class PhoneNumber extends Model
{
    protected $table = 'ai_phone_numbers';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'settings' => 'array',
            'credentials' => 'encrypted:array',
        ];
    }

    protected $hidden = ['credentials'];
    public function inboundAgent() { return $this->belongsTo(Agent::class, 'inbound_agent_id'); }
    public function outboundAgent() { return $this->belongsTo(Agent::class, 'outbound_agent_id'); }
}
