<?php

namespace App\Support;

use App\Models\Contact;
use App\Models\Conversation;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;

/** Sales team rules: who may see which lead and chat. Owners and admins see everything. */
class Team
{
    public static function restricted(?User $u): bool
    {
        return $u && $u->isMember();
    }

    /** Limit a contacts query to the member's own leads. */
    public static function contacts(Builder $q, ?User $u): Builder
    {
        return static::restricted($u) ? $q->where('contacts.assigned_to', $u->id) : $q;
    }

    /** Limit a conversations query to chats with the member's leads (or chats given to them). */
    public static function conversations(Builder $q, ?User $u): Builder
    {
        if (! static::restricted($u)) {
            return $q;
        }

        return $q->where(fn ($w) => $w->where('conversations.assigned_to', $u->id)
            ->orWhereIn('conversations.contact_id', Contact::select('id')->where('assigned_to', $u->id)));
    }

    public static function canSeeContact(?User $u, Contact $c): bool
    {
        return ! static::restricted($u) || (int) $c->assigned_to === (int) $u->id;
    }

    public static function canSeeConversation(?User $u, Conversation $c): bool
    {
        if (! static::restricted($u)) {
            return true;
        }

        return (int) $c->assigned_to === (int) $u->id || (int) Contact::whereKey($c->contact_id)->value('assigned_to') === (int) $u->id;
    }

    /** Give leads to a member (null = take them back). Their chats follow. */
    public static function assign(array $contactIds, ?int $userId): int
    {
        if (! $contactIds) {
            return 0;
        }
        $n = Contact::whereIn('id', $contactIds)->update(['assigned_to' => $userId]);
        Conversation::whereIn('contact_id', $contactIds)->update(['assigned_to' => $userId]);

        return $n;
    }
}
