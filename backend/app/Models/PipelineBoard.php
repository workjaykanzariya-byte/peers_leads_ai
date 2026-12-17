<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class PipelineBoard extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return [];
    }

    public function stages() { return $this->hasMany(PipelineStage::class)->orderBy('position'); }
}
