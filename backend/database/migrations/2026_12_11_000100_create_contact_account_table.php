<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Who each LinkedIn account knows. A person can be a connection of several accounts at once
 * (e.g. a mutual connection of Jay and Chirag), so this is kept per account.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('contact_account', function (Blueprint $t) {
            $t->id();
            $t->foreignId('contact_id')->constrained()->cascadeOnDelete();
            $t->foreignId('linkedin_account_id')->constrained()->cascadeOnDelete();
            $t->string('status')->default('none'); // none | pending | connected | withdrawn
            $t->timestamp('connected_at')->nullable();
            $t->timestamps();
            $t->unique(['contact_id', 'linkedin_account_id']);
            $t->index(['linkedin_account_id', 'status']);
        });
        // Everyone already tied to an account keeps that link.
        DB::statement("insert into contact_account (contact_id, linkedin_account_id, status, connected_at, created_at, updated_at)
            select id, linkedin_account_id, coalesce(connection_status, 'none'), connected_at, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP from contacts where linkedin_account_id is not null");
    }

    public function down(): void
    {
        Schema::dropIfExists('contact_account');
    }
};
