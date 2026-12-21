<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Contact extends Model
{
    protected $table = 'ai_contacts';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'tags' => 'array',
            'fields' => 'array',
            'do_not_call' => 'boolean',
            'last_called_at' => 'datetime',
        ];
    }

    public function calls() { return $this->hasMany(Call::class); }
    public function lists() { return $this->belongsToMany(ContactList::class, 'ai_list_contacts', 'contact_id', 'list_id')->withTimestamps(); }
}
