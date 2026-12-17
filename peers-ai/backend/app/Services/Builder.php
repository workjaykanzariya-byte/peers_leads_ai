<?php

namespace App\Services;

use App\Models\Agent;
use App\Models\KnowledgeBase;

/** "Build with AI": reads a website (optional) and writes a ready agent. */
class Builder
{
    public const GOALS = [
        'qualify' => 'Answer questions from interested people, qualify them and guide good fits to the next step',
        'support' => 'Help existing customers or members with questions (FAQ and support)',
        'outreach' => 'Call people about offers, events or meetings (outbound)',
        'reception' => 'Greet callers and send them to the right team (receptionist)',
        'booking' => 'Book, move or cancel appointments',
    ];

    /** Read the site and describe the business in a few lines, plus suggested goals. */
    public static function readSite(int $ws, string $url): array
    {
        $pages = Crawler::site($url, 10);
        if (! $pages) {
            return ['ok' => false, 'error' => 'Could not read that website. Check the address, or paste a description instead.'];
        }
        $host = parse_url(Crawler::normal($url), PHP_URL_HOST);
        $kb = KnowledgeBase::create(['workspace_id' => $ws, 'name' => 'Website: '.$host, 'status' => 'ready']);
        foreach ($pages as $p) {
            Knowledge::addDoc($kb, 'url', $p['title'] ?: $p['url'], $p['url'], mb_substr($p['text'], 0, 20000));
        }
        $sample = collect($pages)->map(fn ($p) => '# '.$p['title']."\n".mb_substr($p['text'], 0, 2500))->implode("\n\n");
        $d = Llm::json([
            ['role' => 'system', 'content' => 'You read business websites. Answer with JSON only.'],
            ['role' => 'user', 'content' => "Website text:\n".mb_substr($sample, 0, 14000)."\n\nReturn JSON: {\"business_name\": \"...\", \"about\": \"2-3 sentences on what the business does and for whom\", \"facts\": [\"up to 12 short key facts useful on calls: offers, prices, hours, locations, contact details, how to sign up\"], \"missing\": [\"important things a caller may ask that the site does not say\"]}"],
        ], Brain::BUILDER_MODEL, $ws) ?? [];

        return ['ok' => true, 'knowledge_base_id' => $kb->id, 'pages' => count($pages), 'business_name' => $d['business_name'] ?? $host, 'about' => $d['about'] ?? '', 'facts' => $d['facts'] ?? [], 'missing' => $d['missing'] ?? []];
    }

    /** Write the agent: name, prompt, greeting and the details to collect after each call. */
    public static function makeAgent(int $ws, array $in, ?int $userId = null): Agent
    {
        $goal = static::GOALS[$in['goal'] ?? ''] ?? ($in['goal_text'] ?? $in['goal'] ?? 'Answer callers\' questions');
        $facts = implode("\n- ", (array) ($in['facts'] ?? []));
        $d = Llm::json([
            ['role' => 'system', 'content' => 'You design phone agents for businesses. Answer with JSON only.'],
            ['role' => 'user', 'content' => "Business: ".($in['business_name'] ?? 'the business')."\nAbout: ".($in['about'] ?? '')."\nKey facts:\n- $facts\nThings we do not know: ".implode('; ', (array) ($in['missing'] ?? []))."\nWhat the agent should do: $goal\nExtra wishes: ".($in['notes'] ?? 'none')."\nLanguage: ".Brain::languageName($in['language'] ?? 'en-IN')."\n\nReturn JSON:\n{\n \"agent_name\": \"short name, e.g. 'Acme Enquiry Agent'\",\n \"persona\": \"a first name for the agent\",\n \"prompt\": \"full instructions in markdown with sections: ## Role, ## Call flow (numbered steps), ## Rules (never invent facts; if unsure say the team will follow up), ## Reference information (the key facts)\",\n \"welcome_message\": \"first sentence the agent says\",\n \"fields\": [{\"key\": \"snake_case\", \"type\": \"text|boolean|number|enum\", \"options\": [\"for enum\"], \"about\": \"what to record\"}]\n}"],
        ], Brain::BUILDER_MODEL + ['num_ctx' => 12000], $ws) ?? [];

        $fields = collect($d['fields'] ?? [])->filter(fn ($f) => ! empty($f['key']))->take(8)->map(fn ($f) => [
            'key' => preg_replace('/\W+/', '_', strtolower($f['key'])), 'type' => in_array($f['type'] ?? '', ['text', 'boolean', 'number', 'enum']) ? $f['type'] : 'text',
            'options' => $f['options'] ?? [], 'about' => $f['about'] ?? '',
        ])->values()->all();

        return Agent::create([
            'workspace_id' => $ws,
            'name' => $d['agent_name'] ?? (($in['business_name'] ?? 'New').' Agent'),
            'channel' => $in['channel'] ?? 'voice',
            'prompt' => $d['prompt'] ?? "## Role\nYou are a helpful assistant for {$in['business_name']}.",
            'welcome_mode' => 'ai_first',
            'welcome_message' => $d['welcome_message'] ?? 'Hello! How can I help you today?',
            'llm' => Llm::DEFAULT,
            'voice' => ['provider' => 'browser', 'name' => '', 'rate' => 1, 'pitch' => 1, 'persona' => $d['persona'] ?? 'Maya'],
            'language' => $in['language'] ?? 'en-IN',
            'handbook' => ['natural', 'short', 'no_guess', 'disclose', 'privacy', 'dnc'],
            'functions' => [['type' => 'end_call', 'name' => 'end_call', 'description' => 'when the caller has no more questions']],
            'knowledge_base_ids' => ! empty($in['knowledge_base_id']) ? [(int) $in['knowledge_base_id']] : [],
            'settings' => Catalog::defaultSettings(),
            'post_call' => array_merge(Catalog::defaultPostCall(), $fields),
            'updated_by' => $userId,
        ]);
    }
}
