<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Sales team: who owns each lead, extra phone numbers, member mobile, who sent each reply. */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('users', 'phone')) {
            Schema::table('users', fn (Blueprint $t) => $t->string('phone')->nullable());
        }
        Schema::table('contacts', function (Blueprint $t) {
            $t->foreignId('assigned_to')->nullable()->constrained('users')->nullOnDelete();
            $t->jsonb('extra_phones')->nullable();
            $t->index(['workspace_id', 'assigned_to']);
        });
        Schema::table('campaigns', function (Blueprint $t) {
            // New leads this campaign finds go to this member automatically.
            $t->foreignId('assigned_to')->nullable()->constrained('users')->nullOnDelete();
        });
        Schema::table('messages', function (Blueprint $t) {
            $t->foreignId('sent_by')->nullable()->constrained('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('messages', fn (Blueprint $t) => $t->dropConstrainedForeignId('sent_by'));
        Schema::table('campaigns', fn (Blueprint $t) => $t->dropConstrainedForeignId('assigned_to'));
        Schema::table('contacts', function (Blueprint $t) {
            $t->dropIndex(['workspace_id', 'assigned_to']);
            $t->dropConstrainedForeignId('assigned_to');
            $t->dropColumn('extra_phones');
        });
    }
};
