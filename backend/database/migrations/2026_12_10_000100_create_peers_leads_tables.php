<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $t) {
            $t->string('role')->default('member'); // owner | admin | member
            $t->string('first_name')->nullable();
            $t->string('last_name')->nullable();
            $t->string('phone')->nullable();
            $t->string('theme')->default('light');
            $t->boolean('active')->default(true);
        });

        Schema::create('workspaces', function (Blueprint $t) {
            $t->id();
            $t->string('name');
            $t->string('description')->nullable();
            $t->timestamps();
        });

        Schema::create('workspace_user', function (Blueprint $t) {
            $t->id();
            $t->foreignId('workspace_id')->constrained()->cascadeOnDelete();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->unique(['workspace_id', 'user_id']);
        });

        Schema::create('knowledge_bases', function (Blueprint $t) {
            $t->id();
            $t->foreignId('workspace_id')->constrained()->cascadeOnDelete();
            $t->string('name');
            $t->string('website')->nullable();
            $t->string('company_name')->nullable();
            $t->text('who_you_help')->nullable();
            $t->text('what_you_sell')->nullable();
            $t->text('value_proposition')->nullable();
            $t->jsonb('faqs')->default('[]');
            $t->jsonb('objections')->default('[]');
            $t->string('goal')->default('book_meeting');
            $t->text('goal_custom')->nullable();
            $t->text('done_when')->nullable();
            $t->string('booking_link')->nullable();
            $t->string('interested_action')->default('share_link'); // share_link | suggest_times | ask_times
            $t->text('proof_points')->nullable();
            $t->text('never_say')->nullable();
            $t->jsonb('writing_style')->default('{}');
            $t->boolean('reply_assistant_enabled')->default(true);
            $t->string('reply_scope')->default('campaign'); // campaign | all
            $t->boolean('send_to_slack')->default(false);
            $t->timestamps();
        });

        Schema::create('linkedin_accounts', function (Blueprint $t) {
            $t->id();
            $t->foreignId('workspace_id')->constrained()->cascadeOnDelete();
            $t->foreignId('knowledge_base_id')->nullable()->constrained()->nullOnDelete();
            $t->string('name');
            $t->string('headline')->nullable();
            $t->string('profile_url')->nullable();
            $t->string('public_id')->nullable();
            $t->string('avatar_url')->nullable();
            $t->string('status')->default('connected'); // connected | expired | signed_out | paused
            $t->string('driver')->default('simulated'); // simulated | browser
            $t->boolean('is_premium')->default(false);
            $t->boolean('has_sales_navigator')->default(false);
            $t->string('timezone')->default('Asia/Kolkata');
            $t->jsonb('limits')->default('{}');
            $t->jsonb('working_hours')->default('{}');
            $t->string('session_dir')->nullable();
            $t->timestamp('last_synced_at')->nullable();
            $t->timestamps();
        });

        Schema::create('email_accounts', function (Blueprint $t) {
            $t->id();
            $t->foreignId('workspace_id')->constrained()->cascadeOnDelete();
            $t->string('email');
            $t->string('from_name')->nullable();
            $t->string('provider')->default('smtp'); // gmail | outlook | smtp
            $t->string('smtp_host')->nullable();
            $t->integer('smtp_port')->nullable();
            $t->string('smtp_username')->nullable();
            $t->text('smtp_password')->nullable(); // encrypted cast
            $t->string('smtp_encryption')->nullable();
            $t->integer('daily_limit')->default(30);
            $t->boolean('warmup_enabled')->default(true);
            $t->date('warmup_started_on')->nullable();
            $t->string('status')->default('active');
            $t->jsonb('domain_health')->default('{}');
            $t->timestamps();
        });

        Schema::create('contact_lists', function (Blueprint $t) {
            $t->id();
            $t->foreignId('workspace_id')->constrained()->cascadeOnDelete();
            $t->string('name');
            $t->string('kind')->default('contacts'); // contacts | connections
            $t->string('source')->nullable();
            $t->timestamps();
        });

        Schema::create('contacts', function (Blueprint $t) {
            $t->id();
            $t->foreignId('workspace_id')->constrained()->cascadeOnDelete();
            $t->foreignId('contact_list_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('linkedin_account_id')->nullable()->constrained()->nullOnDelete();
            $t->string('first_name')->nullable();
            $t->string('last_name')->nullable();
            $t->string('headline')->nullable();
            $t->string('job_title')->nullable();
            $t->string('company')->nullable();
            $t->string('industry')->nullable();
            $t->string('location')->nullable();
            $t->string('company_size')->nullable();
            $t->string('linkedin_url')->nullable();
            $t->string('public_id')->nullable()->index();
            $t->string('avatar_url')->nullable();
            $t->string('email')->nullable();
            $t->string('email_status')->nullable(); // found | verified | not_found | guessed
            $t->string('phone')->nullable();
            $t->string('website')->nullable();
            $t->text('about')->nullable();
            $t->text('notes')->nullable();
            $t->integer('icp_score')->nullable();
            $t->jsonb('icp_reasons')->default('[]');
            $t->jsonb('tags')->default('[]');
            $t->jsonb('custom_fields')->default('{}');
            $t->string('source')->nullable(); // csv | linkedin_search | sales_navigator | urls | social_signal | manual
            $t->string('connection_status')->default('none'); // none | pending | connected | withdrawn
            $t->timestamp('invited_at')->nullable();
            $t->timestamp('connected_at')->nullable();
            $t->boolean('is_open_profile')->default(false);
            $t->boolean('is_premium')->default(false);
            $t->boolean('blocked')->default(false);
            $t->string('lead_status')->default('new'); // new | contacted | replied | interested | not_interested | meeting | won | lost
            $t->timestamp('last_contacted_at')->nullable();
            $t->timestamps();
            $t->index(['workspace_id', 'connection_status']);
        });

        Schema::create('dnc_entries', function (Blueprint $t) {
            $t->id();
            $t->foreignId('workspace_id')->constrained()->cascadeOnDelete();
            $t->string('type')->default('linkedin_url'); // linkedin_url | email | domain | company | keyword
            $t->string('value');
            $t->string('reason')->nullable();
            $t->timestamps();
        });

        Schema::create('templates', function (Blueprint $t) {
            $t->id();
            $t->foreignId('workspace_id')->nullable()->constrained()->cascadeOnDelete();
            $t->string('type'); // invitation | message | inmail | email | sequence
            $t->string('name');
            $t->string('subject')->nullable();
            $t->text('body')->nullable();
            $t->jsonb('sequence')->nullable();
            $t->boolean('is_library')->default(false);
            $t->timestamps();
        });

        Schema::create('campaigns', function (Blueprint $t) {
            $t->id();
            $t->foreignId('workspace_id')->constrained()->cascadeOnDelete();
            $t->foreignId('linkedin_account_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('email_account_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $t->string('name');
            $t->string('type'); // warmup | invitation | message | inmail | email_finder | sequence
            $t->string('channels')->default('linkedin'); // linkedin | linkedin_email | email
            $t->string('status')->default('draft'); // draft | running | paused | archived | completed
            $t->jsonb('steps')->default('[]'); // sequence graph
            $t->jsonb('schedule')->default('{}');
            $t->jsonb('settings')->default('{}');
            $t->integer('min_icp_score')->nullable();
            $t->timestamp('started_at')->nullable();
            $t->timestamp('completed_at')->nullable();
            $t->timestamps();
        });

        Schema::create('campaign_leads', function (Blueprint $t) {
            $t->id();
            $t->foreignId('campaign_id')->constrained()->cascadeOnDelete();
            $t->foreignId('contact_id')->constrained()->cascadeOnDelete();
            $t->string('status')->default('queued'); // queued | in_progress | waiting | replied | completed | failed | skipped | removed
            $t->string('current_step')->nullable();
            $t->timestamp('next_action_at')->nullable();
            $t->string('last_event')->nullable();
            $t->string('skip_reason')->nullable();
            $t->string('variant')->nullable();
            $t->timestamp('invited_at')->nullable();
            $t->timestamp('accepted_at')->nullable();
            $t->timestamp('replied_at')->nullable();
            $t->timestamp('completed_at')->nullable();
            $t->timestamps();
            $t->unique(['campaign_id', 'contact_id']);
            $t->index(['status', 'next_action_at']);
        });

        Schema::create('activities', function (Blueprint $t) {
            $t->id();
            $t->foreignId('workspace_id')->constrained()->cascadeOnDelete();
            $t->foreignId('linkedin_account_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('email_account_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('campaign_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('campaign_lead_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('contact_id')->nullable()->constrained()->nullOnDelete();
            $t->string('type'); // visit | follow | like | comment | invite | accepted | message | inmail | email | reply | withdraw | email_found
            $t->string('status')->default('done'); // done | failed | simulated
            $t->text('body')->nullable();
            $t->jsonb('meta')->default('{}');
            $t->timestamps();
            $t->index(['linkedin_account_id', 'type', 'created_at']);
        });

        Schema::create('pipeline_boards', function (Blueprint $t) {
            $t->id();
            $t->foreignId('workspace_id')->constrained()->cascadeOnDelete();
            $t->string('name');
            $t->timestamps();
        });

        Schema::create('pipeline_stages', function (Blueprint $t) {
            $t->id();
            $t->foreignId('pipeline_board_id')->constrained()->cascadeOnDelete();
            $t->string('name');
            $t->string('color')->default('#64748b');
            $t->integer('position')->default(0);
            $t->timestamps();
        });

        Schema::create('conversations', function (Blueprint $t) {
            $t->id();
            $t->foreignId('workspace_id')->constrained()->cascadeOnDelete();
            $t->foreignId('contact_id')->constrained()->cascadeOnDelete();
            $t->foreignId('linkedin_account_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('email_account_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('campaign_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('assigned_to')->nullable()->constrained('users')->nullOnDelete();
            $t->foreignId('pipeline_stage_id')->nullable()->constrained()->nullOnDelete();
            $t->string('channel')->default('linkedin'); // linkedin | email
            $t->string('category')->nullable(); // interested | conversation | question | objection | not_interested | out_of_office | needs_answer
            $t->boolean('unread')->default(false);
            $t->boolean('archived')->default(false);
            $t->string('waiting_on')->nullable(); // you | them
            $t->jsonb('tags')->default('[]');
            $t->boolean('hot')->default(false);
            $t->timestamp('last_message_at')->nullable();
            $t->timestamps();
        });

        Schema::create('messages', function (Blueprint $t) {
            $t->id();
            $t->foreignId('conversation_id')->constrained()->cascadeOnDelete();
            $t->string('direction'); // in | out
            $t->text('body');
            $t->string('subject')->nullable();
            $t->string('status')->default('sent'); // sent | pending_approval | rejected | failed | scheduled
            $t->boolean('ai_generated')->default(false);
            $t->foreignId('approved_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamp('sent_at')->nullable();
            $t->timestamps();
        });

        Schema::create('reminders', function (Blueprint $t) {
            $t->id();
            $t->foreignId('workspace_id')->constrained()->cascadeOnDelete();
            $t->foreignId('contact_id')->nullable()->constrained()->cascadeOnDelete();
            $t->foreignId('conversation_id')->nullable()->constrained()->cascadeOnDelete();
            $t->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $t->string('type')->default('reminder'); // reminder | scheduled_message
            $t->text('details')->nullable();
            $t->timestamp('scheduled_for');
            $t->string('status')->default('pending'); // pending | done | sent | cancelled
            $t->timestamps();
        });

        Schema::create('social_signals', function (Blueprint $t) {
            $t->id();
            $t->foreignId('workspace_id')->constrained()->cascadeOnDelete();
            $t->foreignId('linkedin_account_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('contact_list_id')->nullable()->constrained()->nullOnDelete();
            $t->string('name');
            $t->string('type')->default('keyword'); // keyword | hashtag | profile | post
            $t->string('query');
            $t->jsonb('capture')->default('["creators","likers","commenters"]');
            $t->boolean('active')->default(true);
            $t->timestamp('last_run_at')->nullable();
            $t->timestamps();
        });

        Schema::create('signal_posts', function (Blueprint $t) {
            $t->id();
            $t->foreignId('social_signal_id')->constrained()->cascadeOnDelete();
            $t->foreignId('author_contact_id')->nullable()->constrained('contacts')->nullOnDelete();
            $t->string('author_name')->nullable();
            $t->string('author_headline')->nullable();
            $t->text('content')->nullable();
            $t->string('post_url')->nullable();
            $t->integer('likes')->default(0);
            $t->integer('comments')->default(0);
            $t->string('intent')->nullable();
            $t->timestamp('posted_at')->nullable();
            $t->timestamps();
        });

        Schema::create('signal_engagements', function (Blueprint $t) {
            $t->id();
            $t->foreignId('signal_post_id')->constrained()->cascadeOnDelete();
            $t->foreignId('contact_id')->constrained()->cascadeOnDelete();
            $t->string('type'); // creator | liker | commenter
            $t->text('comment')->nullable();
            $t->timestamps();
        });

        Schema::create('integrations', function (Blueprint $t) {
            $t->id();
            $t->foreignId('workspace_id')->constrained()->cascadeOnDelete();
            $t->string('provider'); // hubspot | zoho | slack | webhook | ollama
            $t->text('config')->nullable(); // encrypted json
            $t->boolean('enabled')->default(true);
            $t->timestamp('last_synced_at')->nullable();
            $t->timestamps();
        });

        Schema::create('app_settings', function (Blueprint $t) {
            $t->string('key')->primary();
            $t->jsonb('value')->nullable();
            $t->timestamps();
        });
    }

    public function down(): void
    {
        foreach (['app_settings', 'integrations', 'signal_engagements', 'signal_posts', 'social_signals', 'reminders', 'messages', 'conversations', 'pipeline_stages', 'pipeline_boards', 'activities', 'campaign_leads', 'campaigns', 'templates', 'dnc_entries', 'contacts', 'contact_lists', 'email_accounts', 'linkedin_accounts', 'knowledge_bases', 'workspace_user', 'workspaces'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
