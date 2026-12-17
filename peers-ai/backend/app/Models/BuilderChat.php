<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class BuilderChat extends Model
{
    protected $table = 'ai_builder_chats';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'messages' => 'array',
            'state' => 'array',
        ];
    }

}
