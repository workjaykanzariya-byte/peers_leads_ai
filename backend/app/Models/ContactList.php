<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ContactList extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return [];
    }

    public function contacts() { return $this->hasMany(Contact::class); }
}
