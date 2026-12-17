<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class KnowledgeBase extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return ['faqs' => 'array', 'objections' => 'array', 'writing_style' => 'array', 'reply_assistant_enabled' => 'boolean', 'send_to_slack' => 'boolean'];
    }

}
