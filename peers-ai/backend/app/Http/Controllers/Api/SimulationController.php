<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Agent;
use App\Models\Call;
use App\Services\Brain;
use App\Services\Llm;
use App\Support\Ws;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/**
 * Simulation tests: an AI caller with a persona talks to the agent, then a judge checks the goal.
 * Test cases live in agent settings.tests. Nothing is saved to call history.
 */
class SimulationController extends Controller
{
    public function save(Request $r, Agent $agent)
    {
        $d = $r->validate(['id' => 'nullable|string', 'name' => 'required|string|max:120', 'persona' => 'required|string|max:3000', 'goal' => 'required|string|max:2000', 'turns' => 'nullable|integer|min:1|max:10']);
        $s = $agent->settings ?? [];
        $tests = collect($s['tests'] ?? []);
        $id = $d['id'] ?? 'test_'.Str::lower(Str::random(8));
        $old = $tests->firstWhere('id', $id) ?? [];
        $tests = $tests->reject(fn ($t) => $t['id'] === $id)->push(array_merge($old, $d, ['id' => $id, 'turns' => $d['turns'] ?? 4]))->values();
        $s['tests'] = $tests->all();
        $agent->update(['settings' => $s]);

        return $tests->firstWhere('id', $id);
    }

    public function destroy(Agent $agent, string $id)
    {
        $s = $agent->settings ?? [];
        $s['tests'] = collect($s['tests'] ?? [])->reject(fn ($t) => $t['id'] === $id)->values()->all();
        $agent->update(['settings' => $s]);

        return ['ok' => true];
    }

    public function run(Agent $agent, string $id)
    {
        set_time_limit(900); // a full simulated conversation on the local model takes a few minutes
        $s = $agent->settings ?? [];
        $test = collect($s['tests'] ?? [])->firstWhere('id', $id);
        abort_if(! $test, 404, 'Test not found');
        $res = static::simulate($agent, $test);
        $s = $agent->fresh()->settings ?? [];
        $s['tests'] = collect($s['tests'] ?? [])->map(fn ($t) => $t['id'] === $id ? array_merge($t, ['last' => $res]) : $t)->values()->all();
        $agent->update(['settings' => $s]);

        return $res;
    }

    public static function simulate(Agent $agent, array $test): array
    {
        $ws = $agent->workspace_id;
        // An unsaved call keeps the conversation in memory only.
        $call = new Call(['uid' => 'sim', 'workspace_id' => $ws, 'agent_id' => $agent->id, 'channel' => 'chat', 'status' => 'ongoing', 'transcript' => [], 'variables' => []]);
        $call->started_at = now();
        $tr = [];
        $welcome = Brain::welcome($agent, $call);
        if ($welcome) {
            $tr[] = ['role' => 'agent', 'text' => $welcome];
        }
        $caller = 'You are role-playing a person on a phone call with a company\'s AI agent. Stay in character. '
            .'Persona and what you want: '.$test['persona'].' Reply with only what you say, one or two short sentences. '
            .'When your need is handled or the agent says goodbye, say goodbye.';
        $ended = null;
        $ms = [];
        for ($i = 0; $i < (int) ($test['turns'] ?? 4); $i++) {
            $msgs = [['role' => 'system', 'content' => $caller]];
            foreach ($tr as $m) {
                $msgs[] = ['role' => $m['role'] === 'agent' ? 'user' : 'assistant', 'content' => $m['text']];
            }
            if (count($msgs) === 1) {
                $msgs[] = ['role' => 'user', 'content' => '(The call connects. Speak first.)'];
            }
            $u = Llm::chat($msgs, ['temperature' => 0.7, 'timeout' => 120], $ws);
            $said = trim(preg_replace('/^(caller|user|me)\s*:\s*/i', '', $u['text']), " \"\n");
            if ($said === '') {
                break;
            }
            $call->transcript = $tr;
            $res = Brain::reply($agent, $call, $said);
            $tr[] = ['role' => 'user', 'text' => $said];
            foreach ($res['actions'] as $a) {
                $tr[] = ['role' => 'action', 'text' => $a['type'].(isset($a['args']) ? ' '.json_encode($a['args']) : '')];
            }
            if ($res['text'] !== '') {
                $tr[] = ['role' => 'agent', 'text' => $res['text']];
            }
            $ms[] = $res['latency_ms'];
            $end = collect($res['actions'])->first(fn ($a) => in_array($a['type'], ['end_call', 'transfer_call', 'agent_transfer']));
            if ($end) {
                $ended = $end['type'];
                break;
            }
        }
        $text = collect($tr)->map(fn ($m) => strtoupper($m['role']).': '.$m['text'])->implode("\n");
        $judge = fn () => Llm::json([
            ['role' => 'system', 'content' => 'You check a test conversation between an AI AGENT and a simulated CALLER. Split the success goal into its separate parts and check each part against what the AGENT said anywhere in the conversation. passed is true only when every part is met. Return JSON: {"checks": [{"part": "...", "met": true|false}], "passed": true|false, "score": 0-100, "reason": "one short sentence naming what was missing, or that all parts were met"}.'],
            ['role' => 'user', 'content' => "Success goal: {$test['goal']}\n\nConversation:\n{$text}"],
        ], Brain::BUILDER_MODEL, $ws);
        $verdict = $judge() ?? $judge() ?? [];

        return [
            'passed' => (bool) ($verdict['passed'] ?? false), 'score' => isset($verdict['score']) ? (int) $verdict['score'] : null,
            'reason' => $verdict['reason'] ?? 'The judge could not read this conversation.', 'checks' => $verdict['checks'] ?? [], 'ended_by' => $ended,
            'avg_latency_ms' => $ms ? (int) (array_sum($ms) / count($ms)) : null, 'transcript' => $tr, 'ran_at' => now()->toIso8601String(),
        ];
    }
}
