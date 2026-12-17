<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class LinkedinAccount extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return ['limits' => 'array', 'working_hours' => 'array', 'is_premium' => 'boolean', 'has_sales_navigator' => 'boolean', 'last_synced_at' => 'datetime'];
    }

    public function knowledgeBase() { return $this->belongsTo(KnowledgeBase::class); }
    public function campaigns() { return $this->hasMany(Campaign::class); }
    public function activities() { return $this->hasMany(Activity::class); }
}
