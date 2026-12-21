<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Agent;
use App\Models\Folder;
use App\Models\PhoneNumber;
use App\Services\Brain;
use App\Services\Builder;
use App\Services\Catalog;
use App\Services\Llm;
use App\Support\Conf;
use App\Support\Ws;
use Illuminate\Http\Request;

class AgentController extends Controller
{
    protected const FIELDS = ['name', 'channel', 'engine', 'prompt', 'flow', 'welcome_mode', 'welcome_message', 'pause_ms', 'llm', 'voice', 'language', 'timezone', 'handbook', 'functions', 'knowledge_base_ids', 'settings', 'post_call', 'tag', 'folder_id'];

    public function index(Request $r)
    {
        $ws = Ws::id();
        $q = Agent::where('workspace_id', $ws)->orderByDesc('updated_at');
        if ($r->filled('folder_id')) {
            $q->where('folder_id', $r->integer('folder_id'));
        }
        if ($r->filled('search')) {
            $q->where('name', 'ilike', '%'.$r->search.'%');
        }
        if ($r->filled('channel')) {
            $q->where('channel', $r->channel);
        }
        $phones = PhoneNumber::where('workspace_id', $ws)->get(['number', 'nickname', 'inbound_agent_id', 'outbound_agent_id']);
        $users = \App\Models\User::pluck('name', 'id');

        return [
            'agents' => $q->get()->map(fn ($a) => [
                'id' => $a->id, 'name' => $a->name, 'channel' => $a->channel, 'engine' => $a->engine, 'folder_id' => $a->folder_id,
                'voice' => $a->voice, 'language' => $a->language, 'version' => $a->version, 'published_at' => $a->published_at, 'updated_at' => $a->updated_at,
                'edited_by' => $users[$a->updated_by] ?? null,
                'phones' => $phones->filter(fn ($p) => in_array($a->id, [$p->inbound_agent_id, $p->outbound_agent_id]))->pluck('number')->values(),
            ]),
            'folders' => Folder::where('workspace_id', $ws)->withCount('agents')->orderBy('name')->get(),
        ];
    }

    public function catalog()
    {
        $ws = Ws::id();

        return [
            'handbook' => Catalog::handbook(),
            'templates' => Catalog::templates(),
            'functions' => Catalog::functionTypes(),
            'defaults' => ['settings' => Catalog::defaultSettings(), 'post_call' => Catalog::defaultPostCall(), 'llm' => Llm::DEFAULT],
            'goals' => Builder::GOALS,
            'providers' => collect(Conf::providers($ws))->map(fn ($p) => ['id' => $p['id'], 'name' => $p['name'], 'type' => $p['type'], 'models' => Llm::models($p)]),
            'voices' => Conf::get('voices', [], $ws) ?: [],
        ];
    }

    public function store(Request $r)
    {
        $d = $r->validate(['name' => 'nullable|string|max:120', 'channel' => 'nullable|in:voice,chat', 'engine' => 'nullable|in:single_prompt,flow', 'template' => 'nullable|string', 'folder_id' => 'nullable|integer', 'describe' => 'nullable|string|max:4000']);
        $ws = Ws::id();
        if (! empty($d['describe'])) {
            $a = Builder::makeAgent($ws, ['business_name' => Conf::get('company.name', 'our company'), 'goal_text' => $d['describe'], 'channel' => $d['channel'] ?? 'voice'], $r->user()->id);
            $a->update(['folder_id' => $d['folder_id'] ?? null]);

            return $a;
        }
        $tpl = collect(Catalog::templates())->firstWhere('key', $d['template'] ?? '');
        $post = Catalog::defaultPostCall();
        foreach ($tpl['fields'] ?? [] as $f) {
            $post[] = $f + ['about' => ''];
        }

        return Agent::create([
            'workspace_id' => $ws,
            'folder_id' => $d['folder_id'] ?? null,
            'name' => $d['name'] ?? ($tpl['title'] ?? (($d['channel'] ?? 'voice') === 'chat' ? 'New chat agent' : 'New voice agent')),
            'channel' => $d['channel'] ?? 'voice',
            'engine' => $d['engine'] ?? 'single_prompt',
            'prompt' => $tpl['prompt'] ?? "## Role\nYou are a friendly assistant for {{company}}.\n\n## Steps\n1. Greet the caller.\n2. Help with their question.\n3. End the call politely.",
            'flow' => ($d['engine'] ?? '') === 'flow' ? ['nodes' => [['id' => 'start', 'type' => 'conversation', 'title' => 'Greeting', 'instruction' => 'Greet the caller and ask how you can help.', 'x' => 80, 'y' => 120, 'edges' => []]]] : null,
            'welcome_mode' => 'ai_first',
            'welcome_message' => $tpl['welcome'] ?? 'Hello! How can I help you today?',
            'llm' => Llm::DEFAULT,
            'voice' => ['provider' => 'browser', 'name' => '', 'rate' => 1, 'pitch' => 1, 'persona' => 'Maya'],
            'language' => 'en-IN',
            'handbook' => ['natural', 'short', 'no_guess', 'disclose', 'privacy', 'dnc'],
            'functions' => [['type' => 'end_call', 'name' => 'end_call', 'description' => 'when the conversation is complete']],
            'knowledge_base_ids' => [],
            'settings' => Catalog::defaultSettings(),
            'post_call' => $post,
            'updated_by' => $r->user()->id,
        ]);
    }

    public function show(Agent $agent)
    {
        $agent->load('versions:id,agent_id,version,created_at');

        return $agent;
    }

    public function update(Request $r, Agent $agent)
    {
        $d = $r->validate([
            'name' => 'sometimes|string|max:120', 'channel' => 'sometimes|in:voice,chat', 'engine' => 'sometimes|in:single_prompt,flow',
            'prompt' => 'sometimes|nullable|string', 'flow' => 'sometimes|nullable|array',
            'welcome_mode' => 'sometimes|in:ai_first,ai_dynamic,user_first', 'welcome_message' => 'sometimes|nullable|string|max:2000',
            'pause_ms' => 'sometimes|integer|min:0|max:10000', 'llm' => 'sometimes|array', 'voice' => 'sometimes|array',
            'language' => 'sometimes|string|max:20', 'timezone' => 'sometimes|timezone', 'handbook' => 'sometimes|array',
            'functions' => 'sometimes|array', 'knowledge_base_ids' => 'sometimes|array', 'settings' => 'sometimes|array',
            'post_call' => 'sometimes|array', 'tag' => 'sometimes|nullable|string|max:40', 'folder_id' => 'sometimes|nullable|integer',
        ]);
        if (isset($d['settings'])) {
            unset($d['settings']['tests']); // simulation tests are saved through their own routes
            $d['settings'] = array_replace_recursive(Catalog::defaultSettings(), $agent->settings ?? [], $d['settings']);
            $d['settings']['tests'] = $agent->settings['tests'] ?? [];
            foreach (['pronunciation', 'redact', 'guardrails', 'events', 'default_variables'] as $listKey) {
                foreach ($d['settings'] as $sec => $vals) {
                    if (is_array($vals) && array_key_exists($listKey, $r->input("settings.$sec", []))) {
                        $d['settings'][$sec][$listKey] = $r->input("settings.$sec.$listKey");
                    }
                }
            }
        }
        $agent->update($d + ['updated_by' => $r->user()->id]);

        return $agent->fresh();
    }

    public function destroy(Agent $agent)
    {
        $agent->delete();

        return ['ok' => true];
    }

    public function duplicate(Request $r, Agent $agent)
    {
        $copy = $agent->replicate(['version', 'published_at']);
        $copy->name = $agent->name.' (copy)';
        $copy->updated_by = $r->user()->id;
        $copy->save();

        return $copy;
    }

    /** Save this setup as a numbered version; calls use the agent as it is now. */
    public function publish(Request $r, Agent $agent)
    {
        $next = $agent->version + 1;
        $agent->versions()->create(['version' => $next, 'snapshot' => $agent->only(self::FIELDS), 'created_by' => $r->user()->id]);
        $agent->update(['version' => $next, 'published_at' => now()]);

        return $agent->fresh()->load('versions:id,agent_id,version,created_at');
    }

    public function restore(Request $r, Agent $agent, int $version)
    {
        $v = $agent->versions()->where('version', $version)->firstOrFail();
        $agent->update(array_intersect_key($v->snapshot, array_flip(self::FIELDS)) + ['updated_by' => $r->user()->id]);

        return $agent->fresh()->load('versions:id,agent_id,version,created_at');
    }

    public function export(Agent $agent)
    {
        return response()->json(['peers_ai_agent' => 1] + $agent->only(self::FIELDS))
            ->header('Content-Disposition', 'attachment; filename="'.preg_replace('/\W+/', '-', strtolower($agent->name)).'.json"');
    }

    public function import(Request $r)
    {
        $data = $r->validate(['agent' => 'required|array'])['agent'];
        $row = array_intersect_key($data, array_flip(self::FIELDS));
        $row['knowledge_base_ids'] = [];
        $row['folder_id'] = null;

        return Agent::create($row + ['workspace_id' => Ws::id(), 'name' => 'Imported agent', 'settings' => Catalog::defaultSettings(), 'post_call' => Catalog::defaultPostCall(), 'updated_by' => $r->user()->id]);
    }

    /** Rewrite the prompt with AI from an instruction ("Build with AI" in the editor). */
    public function improve(Request $r, Agent $agent)
    {
        $ask = $r->validate(['instruction' => 'required|string|max:2000'])['instruction'];
        // The small AI on this PC reads only part of a long text, and would hand back a shortened script.
        abort_if(mb_strlen((string) $agent->prompt) > 18000, 422, 'These instructions are too long for Edit with AI. Please edit the text directly in the box.');
        $res = Llm::chat([
            ['role' => 'system', 'content' => 'You edit instructions for AI phone agents. Return only the full new instructions in markdown, nothing else.'],
            ['role' => 'user', 'content' => "Current instructions:\n{$agent->prompt}\n\nChange requested: $ask"],
        ], Brain::BUILDER_MODEL, $agent->workspace_id);
        abort_if(! $res['text'], 502, 'The AI did not answer: '.($res['error'] ?? 'empty reply'));

        return ['prompt' => $res['text']];
    }

    public function folderStore(Request $r)
    {
        return Folder::create(['workspace_id' => Ws::id(), 'name' => $r->validate(['name' => 'required|string|max:80'])['name']]);
    }

    public function folderUpdate(Request $r, Folder $folder)
    {
        $folder->update($r->validate(['name' => 'required|string|max:80']));

        return $folder;
    }

    public function folderDestroy(Folder $folder)
    {
        $folder->delete();

        return ['ok' => true];
    }
}
