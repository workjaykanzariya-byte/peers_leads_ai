<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class KnowledgeBase extends Model
{
    protected $table = 'ai_knowledge_bases';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'settings' => 'array',
        ];
    }

    public function docs() { return $this->hasMany(KbDoc::class); }
    public function chunks() { return $this->hasMany(KbChunk::class); }
}
