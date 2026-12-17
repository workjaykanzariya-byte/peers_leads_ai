<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AgentVersion extends Model
{
    protected $table = 'ai_agent_versions';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'snapshot' => 'array',
        ];
    }

}
