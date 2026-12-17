<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class KbDoc extends Model
{
    protected $table = 'ai_kb_docs';

    protected $guarded = ['id'];

    public function knowledgeBase() { return $this->belongsTo(KnowledgeBase::class); }
}
