<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** A named group of contacts, for example "Ahmedabad event, December". A contact can be in many lists. */
class ContactList extends Model
{
    protected $table = 'ai_lists';

    protected $guarded = ['id'];

    public function contacts() { return $this->belongsToMany(Contact::class, 'ai_list_contacts', 'list_id', 'contact_id')->withTimestamps(); }
}
