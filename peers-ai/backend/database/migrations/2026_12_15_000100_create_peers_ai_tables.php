<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Peers AI owns only ai_* tables. users, workspaces and login tokens belong to Peers Leads and are only read here.
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ai_cache', function (Blueprint $t) {
            $t->string('key')->primary();
            $t->mediumText('value');
            $t->integer('expiration')->index();
        });
        Schema::create('ai_cache_locks', function (Blueprint $t) {
            $t->string('key')->primary();
            $t->string('owner');
            $t->integer('expiration')->index();
        });
        Schema::create('ai_jobs', function (Blueprint $t) {
            $t->id();
            $t->string('queue')->index();
            $t->longText('payload');
            $t->unsignedTinyInteger('attempts');
            $t->unsignedInteger('reserved_at')->nullable();
            $t->unsignedInteger('available_at');
            $t->unsignedInteger('created_at');
        });
        Schema::create('ai_settings', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('workspace_id')->index();
            $t->string('key');
            $t->jsonb('value')->nullable();
            $t->timestamps();
            $t->unique(['workspace_id', 'key']);
        });
        Schema::create('ai_folders', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('workspace_id')->index();
            $t->string('name');
            $t->timestamps();
        });
        Schema::create('ai_knowledge_bases', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('workspace_id')->index();
            $t->string('name');
            $t->string('status')->default('ready'); // building | ready | error
            $t->jsonb('settings')->nullable(); // chunk size, top k, auto refresh
            $t->timestamps();
        });
        Schema::create('ai_kb_docs', function (Blueprint $t) {
            $t->id();
            $t->foreignId('knowledge_base_id')->constrained('ai_knowledge_bases')->cascadeOnDelete();
            $t->string('type'); // url | file | text
            $t->string('title')->nullable();
            $t->text('source')->nullable();
            $t->longText('content')->nullable();
            $t->string('status')->default('ready');
            $t->text('error')->nullable();
            $t->unsignedInteger('chars')->default(0);
            $t->timestamps();
        });
        Schema::create('ai_kb_chunks', function (Blueprint $t) {
            $t->id();
            $t->foreignId('knowledge_base_id')->constrained('ai_knowledge_bases')->cascadeOnDelete();
            $t->foreignId('doc_id')->constrained('ai_kb_docs')->cascadeOnDelete();
            $t->text('content');
            $t->jsonb('embedding')->nullable();
            $t->timestamps();
        });
        Schema::create('ai_agents', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('workspace_id')->index();
            $t->foreignId('folder_id')->nullable()->constrained('ai_folders')->nullOnDelete();
            $t->string('name');
            $t->string('channel')->default('voice'); // voice | chat
            $t->string('engine')->default('single_prompt'); // single_prompt | flow
            $t->longText('prompt')->nullable();
            $t->jsonb('flow')->nullable();
            $t->string('welcome_mode')->default('ai_first'); // ai_first | ai_dynamic | user_first
            $t->text('welcome_message')->nullable();
            $t->unsignedInteger('pause_ms')->default(0);
            $t->jsonb('llm')->nullable();
            $t->jsonb('voice')->nullable();
            $t->string('language')->default('en-IN');
            $t->string('timezone')->default('Asia/Kolkata');
            $t->jsonb('handbook')->nullable();
            $t->jsonb('functions')->nullable();
            $t->jsonb('knowledge_base_ids')->nullable();
            $t->jsonb('settings')->nullable();
            $t->jsonb('post_call')->nullable();
            $t->string('tag')->nullable();
            $t->unsignedInteger('version')->default(0);
            $t->timestamp('published_at')->nullable();
            $t->unsignedBigInteger('updated_by')->nullable();
            $t->timestamps();
        });
        Schema::create('ai_agent_versions', function (Blueprint $t) {
            $t->id();
            $t->foreignId('agent_id')->constrained('ai_agents')->cascadeOnDelete();
            $t->unsignedInteger('version');
            $t->jsonb('snapshot');
            $t->unsignedBigInteger('created_by')->nullable();
            $t->timestamps();
        });
        Schema::create('ai_contacts', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('workspace_id')->index();
            $t->string('phone')->nullable()->index();
            $t->string('first_name')->nullable();
            $t->string('last_name')->nullable();
            $t->string('email')->nullable();
            $t->jsonb('tags')->nullable();
            $t->jsonb('fields')->nullable();
            $t->boolean('do_not_call')->default(false);
            $t->text('memory')->nullable();
            $t->string('external_id')->nullable();
            $t->timestamps();
        });
        Schema::create('ai_phone_numbers', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('workspace_id')->index();
            $t->string('number');
            $t->string('nickname')->nullable();
            $t->string('provider')->default('sip'); // twilio | plivo | exotel | telnyx | sip
            $t->text('credentials')->nullable(); // encrypted JSON
            $t->foreignId('inbound_agent_id')->nullable()->constrained('ai_agents')->nullOnDelete();
            $t->foreignId('outbound_agent_id')->nullable()->constrained('ai_agents')->nullOnDelete();
            $t->string('status')->default('active');
            $t->jsonb('settings')->nullable();
            $t->timestamps();
        });
        Schema::create('ai_campaigns', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('workspace_id')->index();
            $t->string('name');
            $t->string('kind')->default('standard'); // standard | auto
            $t->foreignId('agent_id')->nullable()->constrained('ai_agents')->nullOnDelete();
            $t->foreignId('phone_number_id')->nullable()->constrained('ai_phone_numbers')->nullOnDelete();
            $t->string('status')->default('draft'); // draft | scheduled | running | paused | completed
            $t->jsonb('settings')->nullable(); // schedule window, concurrency, retries, rules
            $t->timestamp('starts_at')->nullable();
            $t->timestamps();
        });
        Schema::create('ai_calls', function (Blueprint $t) {
            $t->id();
            $t->string('uid')->unique();
            $t->unsignedBigInteger('workspace_id')->index();
            $t->foreignId('agent_id')->nullable()->constrained('ai_agents')->nullOnDelete();
            $t->unsignedInteger('agent_version')->default(0);
            $t->string('channel'); // web_call | phone_call | chat
            $t->string('direction')->nullable(); // inbound | outbound
            $t->string('from_number')->nullable();
            $t->string('to_number')->nullable();
            $t->string('status')->default('registered'); // registered | ongoing | ended | error
            $t->timestamp('started_at')->nullable();
            $t->timestamp('ended_at')->nullable();
            $t->unsignedInteger('duration_ms')->default(0);
            $t->string('end_reason')->nullable();
            $t->jsonb('transcript')->nullable();
            $t->string('recording_path')->nullable();
            $t->jsonb('analysis')->nullable();
            $t->jsonb('qa')->nullable();
            $t->jsonb('variables')->nullable();
            $t->unsignedInteger('latency_ms')->nullable();
            $t->unsignedInteger('tokens')->default(0);
            $t->decimal('cost', 10, 4)->default(0);
            $t->foreignId('contact_id')->nullable()->constrained('ai_contacts')->nullOnDelete();
            $t->foreignId('campaign_id')->nullable()->constrained('ai_campaigns')->nullOnDelete();
            $t->foreignId('phone_number_id')->nullable()->constrained('ai_phone_numbers')->nullOnDelete();
            $t->boolean('is_test')->default(false);
            $t->timestamps();
            $t->index(['workspace_id', 'channel', 'created_at']);
        });
        Schema::create('ai_campaign_contacts', function (Blueprint $t) {
            $t->id();
            $t->foreignId('campaign_id')->constrained('ai_campaigns')->cascadeOnDelete();
            $t->foreignId('contact_id')->constrained('ai_contacts')->cascadeOnDelete();
            $t->string('status')->default('queued'); // queued | calling | done | failed | skipped
            $t->unsignedInteger('attempts')->default(0);
            $t->foreignId('last_call_id')->nullable()->constrained('ai_calls')->nullOnDelete();
            $t->timestamp('next_attempt_at')->nullable();
            $t->jsonb('variables')->nullable();
            $t->timestamps();
            $t->unique(['campaign_id', 'contact_id']);
        });
        Schema::create('ai_api_keys', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('workspace_id')->index();
            $t->string('name');
            $t->string('kind')->default('secret'); // secret | public
            $t->string('key_hash')->unique();
            $t->string('last4', 8);
            $t->timestamp('last_used_at')->nullable();
            $t->timestamps();
        });
        Schema::create('ai_builder_chats', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('workspace_id')->index();
            $t->unsignedBigInteger('user_id');
            $t->string('title')->default('New chat');
            $t->jsonb('messages')->nullable();
            $t->jsonb('state')->nullable();
            $t->timestamps();
        });
    }

    public function down(): void
    {
        foreach (['ai_builder_chats', 'ai_api_keys', 'ai_campaign_contacts', 'ai_calls', 'ai_campaigns', 'ai_phone_numbers', 'ai_contacts', 'ai_agent_versions', 'ai_agents', 'ai_kb_chunks', 'ai_kb_docs', 'ai_knowledge_bases', 'ai_folders', 'ai_settings', 'ai_jobs', 'ai_cache_locks', 'ai_cache'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
