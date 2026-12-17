<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Call extends Model
{
    protected $table = 'ai_calls';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'transcript' => 'array',
            'analysis' => 'array',
            'qa' => 'array',
            'variables' => 'array',
            'started_at' => 'datetime',
            'ended_at' => 'datetime',
            'is_test' => 'boolean',
            'cost' => 'float',
        ];
    }

    public function agent() { return $this->belongsTo(Agent::class); }
    public function contact() { return $this->belongsTo(Contact::class); }
    public function campaign() { return $this->belongsTo(Campaign::class); }
    public function phoneNumber() { return $this->belongsTo(PhoneNumber::class); }
    public function getRouteKeyName() { return 'uid'; }
}
