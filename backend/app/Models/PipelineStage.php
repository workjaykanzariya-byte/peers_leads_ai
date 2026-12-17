<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class PipelineStage extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return [];
    }

    public function board() { return $this->belongsTo(PipelineBoard::class, 'pipeline_board_id'); }
}
