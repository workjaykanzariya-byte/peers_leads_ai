<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ContactAccount extends Model
{
    protected $table = 'contact_account';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['connected_at' => 'datetime'];
    }

    public function contact() { return $this->belongsTo(Contact::class); }
}
