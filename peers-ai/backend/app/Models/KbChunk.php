<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class KbChunk extends Model
{
    protected $table = 'ai_kb_chunks';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'embedding' => 'array',
        ];
    }

}
