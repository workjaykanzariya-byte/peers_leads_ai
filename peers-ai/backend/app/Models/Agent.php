<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Agent extends Model
{
    protected $table = 'ai_agents';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'flow' => 'array',
            'llm' => 'array',
            'voice' => 'array',
            'handbook' => 'array',
            'functions' => 'array',
            'knowledge_base_ids' => 'array',
            'settings' => 'array',
            'post_call' => 'array',
            'published_at' => 'datetime',
        ];
    }

    public function folder() { return $this->belongsTo(Folder::class); }
    public function versions() { return $this->hasMany(AgentVersion::class); }
    public function calls() { return $this->hasMany(Call::class); }
}
