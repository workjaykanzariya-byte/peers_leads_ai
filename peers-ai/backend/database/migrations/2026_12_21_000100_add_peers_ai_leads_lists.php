<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Leads and lists: a lead status on every contact, lists of contacts, and the result of each campaign call. Only adds, never changes old data. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('ai_contacts', function (Blueprint $t) {
            $t->string('status')->default('new')->index(); // new | interested | call_back | not_interested | do_not_call | wrong_number | no_answer | unclear
            $t->string('app_status')->nullable(); // wish_posted | installed | will_download_later | not_agreed
            $t->text('notes')->nullable();
            $t->string('need')->nullable();
            $t->string('best_time')->nullable();
            $t->timestamp('last_called_at')->nullable();
        });
        Schema::create('ai_lists', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('workspace_id')->index();
            $t->string('name');
            $t->text('description')->nullable();
            $t->timestamps();
        });
        Schema::create('ai_list_contacts', function (Blueprint $t) {
            $t->id();
            $t->foreignId('list_id')->constrained('ai_lists')->cascadeOnDelete();
            $t->foreignId('contact_id')->constrained('ai_contacts')->cascadeOnDelete();
            $t->timestamps();
            $t->unique(['list_id', 'contact_id']);
        });
        Schema::table('ai_campaign_contacts', function (Blueprint $t) {
            $t->string('outcome')->nullable(); // the lead status this call gave, or no_answer / failed
        });
    }

    public function down(): void
    {
        Schema::table('ai_campaign_contacts', fn (Blueprint $t) => $t->dropColumn('outcome'));
        Schema::dropIfExists('ai_list_contacts');
        Schema::dropIfExists('ai_lists');
        Schema::table('ai_contacts', fn (Blueprint $t) => $t->dropColumn(['status', 'app_status', 'notes', 'need', 'best_time', 'last_called_at']));
    }
};
