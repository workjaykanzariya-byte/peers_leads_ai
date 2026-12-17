<?php

namespace App\Services;

use App\Models\AppSetting;
use App\Models\KnowledgeBase;
use App\Models\PipelineBoard;
use App\Models\Template;
use App\Models\Workspace;

/** Baseline data for a new workspace: template library, pipeline board, knowledge base, settings. */
class Seeder
{
    public static function baseline(Workspace $ws, ?string $company = null): void
    {
        if ($company) {
            AppSetting::put('company.name', $company);
        }
        if (AppSetting::get('safety.live_mode') === null) {
            AppSetting::put('safety.live_mode', false);
            AppSetting::put('safety.global_pause', false);
            AppSetting::put('engine.fast_mode', true);
        }

        if (! Template::where('is_library', true)->exists()) {
            foreach (static::library() as $t) {
                Template::create($t + ['is_library' => true]);
            }
        }

        if (! PipelineBoard::where('workspace_id', $ws->id)->exists()) {
            $board = PipelineBoard::create(['workspace_id' => $ws->id, 'name' => 'Sales pipeline']);
            foreach ([['New reply', '#0ea5e9'], ['Interested', '#14b8a6'], ['Meeting booked', '#8b5cf6'], ['Proposal sent', '#f59e0b'], ['Won', '#22c55e'], ['Lost', '#ef4444']] as $i => [$n, $c]) {
                $board->stages()->create(['name' => $n, 'color' => $c, 'position' => $i]);
            }
        }

        if (! KnowledgeBase::where('workspace_id', $ws->id)->exists()) {
            KnowledgeBase::create([
                'workspace_id' => $ws->id,
                'name' => 'Main knowledge base',
                'company_name' => AppSetting::get('company.name', 'Peers Global'),
                'goal' => 'book_meeting',
                'done_when' => 'The lead books a call or agrees to a specific day and time.',
                'interested_action' => 'share_link',
                'writing_style' => [
                    'tone' => 'friendly', 'length' => 'short', 'personalisation' => 'medium',
                    'open' => 'First name, then straight to the point.',
                    'end' => 'One short, easy question.',
                    'use_words' => 'you, your team, simple, quick',
                    'avoid_words' => 'synergy, leverage, game changer, touch base',
                    'do' => 'Answer their question first. Keep sentences short.',
                    'dont' => 'No hard selling, no long paragraphs, no emojis.',
                ],
                'faqs' => [],
                'objections' => [],
            ]);
        }
    }

    public static function library(): array
    {
        return [
            ['type' => 'invitation', 'name' => 'Fellow business owner', 'body' => 'Hi {first_name}, I connect with business owners in {industry} to share ideas and opportunities. Would be glad to have you in my network.'],
            ['type' => 'invitation', 'name' => 'Community invite', 'body' => 'Hi {first_name}, I run a community for founders and CXOs like you. Thought it would be great to connect.'],
            ['type' => 'invitation', 'name' => 'Short and simple', 'body' => 'Hi {first_name}, came across your work at {company} and would love to connect.'],
            ['type' => 'message', 'name' => 'Thank you for connecting', 'body' => "Thanks for accepting, {first_name}! Glad to be connected. What's keeping you busy at {company} these days?"],
            ['type' => 'message', 'name' => 'Membership introduction', 'body' => "Hi {first_name}, I'm with {my_company}, a network where business owners meet, share leads and grow together. Given your role at {company}, I think you'd be a great fit. Open to a 15-minute call this week?"],
            ['type' => 'message', 'name' => 'Gentle follow-up', 'body' => 'Hi {first_name}, just bringing this back to the top of your inbox. Would a short call next week work?'],
            ['type' => 'message', 'name' => 'Value first', 'body' => "Hi {first_name}, members like you at {my_company} usually join for warm introductions and referrals. Happy to share how it works, no pressure."],
            ['type' => 'message', 'name' => 'Last follow-up', 'body' => "Hi {first_name}, I don't want to crowd your inbox, so this is my last note. If growing your network ever becomes a priority, I'm one message away."],
            ['type' => 'message', 'name' => 'After an event', 'body' => 'Hi {first_name}, great to connect after the event. Would love to hear what you are working on at {company}.'],
            ['type' => 'message', 'name' => 'Offer to help', 'body' => "Hi {first_name}, if there's anything I can help with, an introduction or a resource, just say the word."],
            ['type' => 'inmail', 'name' => 'Open profile intro', 'subject' => 'A quick idea for {company}', 'body' => 'Hi {first_name}, I lead {my_company}, a members-only network for business owners. I think you would get a lot out of it. Open to a short chat?'],
            ['type' => 'email', 'name' => 'Email intro', 'subject' => 'Quick question, {first_name}', 'body' => "Hi {first_name},\n\nI'm reaching out from {my_company}. We help business owners like you meet the right partners and clients.\n\nWould you be open to a 15-minute call next week?\n\nBest,\n{my_name}"],
            ['type' => 'sequence', 'name' => 'Visit, invite, thank you, 2 follow-ups', 'sequence' => static::defaultSequence()],
        ];
    }

    public static function defaultSequence(): array
    {
        return [
            ['id' => 's1', 'type' => 'visit', 'delay' => ['value' => 0, 'unit' => 'days']],
            ['id' => 's2', 'type' => 'invite', 'delay' => ['value' => 1, 'unit' => 'days'], 'note' => 'Hi {first_name}, I connect with business owners in {industry} to share ideas and opportunities. Would be glad to have you in my network.', 'accept_wait_days' => 14,
                'accepted' => [
                    ['id' => 's3', 'type' => 'message', 'delay' => ['value' => 0, 'unit' => 'days'], 'body' => "Thanks for accepting, {first_name}! I'm with {my_company}, a network where business owners share leads and grow together. Would you be open to a quick call?"],
                    ['id' => 's4', 'type' => 'message', 'delay' => ['value' => 3, 'unit' => 'days'], 'body' => 'Hi {first_name}, just bringing this back to the top of your inbox. Would a short call next week work?'],
                    ['id' => 's5', 'type' => 'message', 'delay' => ['value' => 5, 'unit' => 'days'], 'body' => "Hi {first_name}, last note from me. If growing your network becomes a priority, I'm one message away."],
                ],
                'not_accepted' => [
                    ['id' => 's6', 'type' => 'inmail', 'delay' => ['value' => 0, 'unit' => 'days'], 'subject' => 'A quick idea for {company}', 'body' => 'Hi {first_name}, I sent you an invite a while ago. I lead {my_company}, a network for business owners. Open to a short chat?'],
                    ['id' => 's7', 'type' => 'withdraw', 'delay' => ['value' => 1, 'unit' => 'days']],
                ],
            ],
        ];
    }

    /** Ready-made step lists for each campaign type. */
    public static function preset(string $type): array
    {
        return match ($type) {
            'warmup' => [
                ['id' => 'w1', 'type' => 'visit', 'delay' => ['value' => 0, 'unit' => 'days']],
                ['id' => 'w2', 'type' => 'follow', 'delay' => ['value' => 1, 'unit' => 'days']],
                ['id' => 'w3', 'type' => 'like', 'delay' => ['value' => 1, 'unit' => 'days']],
            ],
            'invitation' => [
                ['id' => 'i1', 'type' => 'invite', 'delay' => ['value' => 0, 'unit' => 'days'], 'note' => 'Hi {first_name}, came across your work at {company} and would love to connect.', 'accept_wait_days' => 21, 'accepted' => [], 'not_accepted' => [['id' => 'i2', 'type' => 'withdraw', 'delay' => ['value' => 0, 'unit' => 'days']]]],
            ],
            'message' => [
                ['id' => 'm1', 'type' => 'message', 'delay' => ['value' => 0, 'unit' => 'days'], 'body' => 'Hi {first_name}, hope business is going well at {company}!'],
                ['id' => 'm2', 'type' => 'message', 'delay' => ['value' => 3, 'unit' => 'days'], 'body' => 'Hi {first_name}, just following up on my last message.'],
            ],
            'inmail' => [
                ['id' => 'n1', 'type' => 'inmail', 'delay' => ['value' => 0, 'unit' => 'days'], 'subject' => 'A quick idea for {company}', 'body' => 'Hi {first_name}, I lead {my_company}, a network for business owners. Open to a short chat?'],
            ],
            'email_finder' => [
                ['id' => 'e1', 'type' => 'find_email', 'delay' => ['value' => 0, 'unit' => 'days']],
            ],
            default => static::defaultSequence(),
        };
    }
}
