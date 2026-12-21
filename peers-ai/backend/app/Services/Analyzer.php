<?php

namespace App\Services;

use App\Models\Call;
use Illuminate\Support\Facades\Http;

/** After a call: summary, success, sentiment, custom fields, contact memory, QA score and webhook. */
class Analyzer
{
    public static function transcriptText(Call $call): string
    {
        return collect($call->transcript ?? [])->filter(fn ($m) => in_array($m['role'], ['agent', 'user']))
            ->map(fn ($m) => ($m['role'] === 'agent' ? 'Agent' : 'Caller').': '.$m['text'])->implode("\n");
    }

    public static function run(Call $call): Call
    {
        $agent = $call->agent;
        $text = static::transcriptText($call);
        // Agents on Modal: the same bigger brain writes the notes, it understands Hindi and Gujarati better than the small one on this PC.
        $brain = RemoteSpeech::for($agent) ? Brain::llm($agent) : Brain::BUILDER_MODEL;
        $fields = array_values(array_filter($agent?->post_call ?? Catalog::defaultPostCall(), fn ($f) => empty($f['builtin'])));
        $analysis = ['summary' => '', 'successful' => null, 'sentiment' => 'neutral', 'custom' => []];
        if (trim($text) !== '' && collect($call->transcript)->where('role', 'user')->count() > 0) {
            $spec = collect($fields)->map(fn ($f) => "\"{$f['key']}\": ".match ($f['type'] ?? 'text') {
                'boolean' => 'true or false',
                'number' => 'a number',
                'enum' => 'one of '.implode(', ', $f['options'] ?? []),
                default => 'short text',
            }.(! empty($f['about']) ? " ({$f['about']})" : ''))->implode(",\n    ");
            $goal = mb_substr((string) $agent?->prompt, 0, 1500);
            $d = Llm::json([
                ['role' => 'system', 'content' => 'You review phone calls handled by an AI agent. Answer with JSON only.'],
                ['role' => 'user', 'content' => "The agent's instructions (for context):\n$goal\n\nTranscript:\n$text\n\nReturn JSON:\n{\n  \"summary\": \"2-3 sentences about what happened\",\n  \"successful\": true if the agent reached the goal of the call, else false,\n  \"sentiment\": \"positive\", \"neutral\" or \"negative\" (the caller's mood),\n  \"custom\": {\n    $spec\n  },\n  \"qa_score\": 0-100 for how well the agent did,\n  \"qa_issues\": [\"short notes on mistakes, empty if none\"]\n}\nFill \"custom\" only with facts the CALLER gave about themselves (not what the agent said). Use null for anything the caller did not say."],
            ], $brain, $call->workspace_id) ?? [];
            $analysis = [
                'summary' => (string) ($d['summary'] ?? ''),
                'successful' => isset($d['successful']) ? (bool) $d['successful'] : null,
                'sentiment' => in_array($d['sentiment'] ?? '', ['positive', 'neutral', 'negative']) ? $d['sentiment'] : 'neutral',
                'custom' => array_map(fn ($v) => (is_string($v) && in_array(strtolower(trim($v)), ['null', 'none', 'n/a', 'unknown', ''])) ? null : $v, array_intersect_key((array) ($d['custom'] ?? []), array_flip(array_column($fields, 'key')))),
            ];
            $call->qa = ['score' => isset($d['qa_score']) ? (int) $d['qa_score'] : null, 'issues' => array_values((array) ($d['qa_issues'] ?? [])), 'at' => now()->toIso8601String()];
        }
        foreach (collect($call->transcript)->where('role', 'action')->where('type', 'save') as $s) {
            $analysis['custom'][$s['key']] = $s['value'];
        }
        $call->analysis = $analysis;
        $call->save();
        if (($analysis['custom']['lead_status'] ?? null) === 'do_not_call' && ! $call->is_test && RemoteSpeech::for($agent)) {
            static::doNotCall($call);
        }

        if ($call->contact && ($agent?->settings['memory']['save'] ?? true) && $text !== '') {
            $mem = Llm::chat([
                ['role' => 'system', 'content' => 'You keep a short running note about one contact for a company that talks to them by phone and chat. Keep only what changes how an agent should talk to them next time: where they are in the process, what was offered and their answer, objections, follow-ups promised, and when to call back. Drop resolved items. Plain sentences, under 1200 characters. Return only the note.'],
                ['role' => 'user', 'content' => "Current note:\n".($call->contact->memory ?: '(none)')."\n\nNew conversation:\n$text"],
            ], $brain, $call->workspace_id);
            if ($mem['text']) {
                $call->contact->update(['memory' => mb_substr($mem['text'], 0, 2000)]);
            }
        }
        try {
            Leads::fromCall($call);
        } catch (\Throwable $e) {
            \Illuminate\Support\Facades\Log::warning('lead update failed', ['call' => $call->uid, 'error' => $e->getMessage()]);
        }
        static::webhook($call, 'call_analyzed');

        return $call;
    }

    /** They asked not to be called: remember it on the contact, so the number is not dialled again. */
    protected static function doNotCall(Call $call): void
    {
        $num = preg_replace('/[^0-9+]/', '', (string) ($call->direction === 'outbound' ? $call->to_number : $call->from_number));
        if (strlen($num) < 10) {
            return;
        }
        $c = \App\Models\Contact::where('workspace_id', $call->workspace_id)->where('phone', 'like', '%'.substr($num, -10))->first()
            ?? new \App\Models\Contact(['workspace_id' => $call->workspace_id, 'phone' => $num, 'first_name' => strtok(trim((string) ($call->variables['name'] ?? '')), ' ') ?: null]);
        $c->do_not_call = true;
        $c->save();
    }

    public static function webhook(Call $call, string $event): void
    {
        $agent = $call->agent;
        $url = $agent?->settings['webhook']['url'] ?? '' ?: (\App\Support\Conf::get('webhook.url', '', $call->workspace_id) ?: '');
        $events = $agent?->settings['webhook']['events'] ?? ['call_started', 'call_ended', 'call_analyzed'];
        if (! $url || ! in_array($event, $events)) {
            return;
        }
        try {
            Http::timeout((int) ($agent?->settings['webhook']['timeout'] ?? 5))->post($url, ['event' => $event, 'call' => $call->toArray()]);
        } catch (\Throwable) {
            // best effort
        }
    }
}
