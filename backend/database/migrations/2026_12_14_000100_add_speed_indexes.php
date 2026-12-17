<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

// Indexes for the lookups the engine, Inbox and lists run all the time (Postgres does not index foreign keys by itself).
return new class extends Migration
{
    private array $indexes = [
        'messages_conversation_id_idx' => 'messages (conversation_id, id)',
        'messages_sent_by_created_idx' => 'messages (sent_by, created_at)',
        'conversations_contact_id_idx' => 'conversations (contact_id)',
        'conversations_ws_last_msg_idx' => 'conversations (workspace_id, last_message_at)',
        'conversations_assigned_to_idx' => 'conversations (assigned_to)',
        'reminders_status_when_idx' => 'reminders (status, scheduled_for)',
        'reminders_conversation_id_idx' => 'reminders (conversation_id)',
        'campaign_leads_contact_id_idx' => 'campaign_leads (contact_id)',
        'contacts_account_status_idx' => 'contacts (linkedin_account_id, connection_status)',
        'contacts_account_contacted_idx' => 'contacts (linkedin_account_id, last_contacted_at)',
        'activities_ws_created_idx' => 'activities (workspace_id, created_at)',
        'activities_campaign_idx' => 'activities (campaign_id, created_at)',
    ];

    public function up(): void
    {
        if (DB::getDriverName() !== 'pgsql') {
            return;
        }
        foreach ($this->indexes as $name => $on) {
            DB::statement("create index if not exists {$name} on {$on}");
        }
    }

    public function down(): void
    {
        if (DB::getDriverName() !== 'pgsql') {
            return;
        }
        foreach (array_keys($this->indexes) as $name) {
            DB::statement("drop index if exists {$name}");
        }
    }
};
