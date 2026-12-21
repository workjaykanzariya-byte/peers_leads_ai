<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Agent;
use App\Models\Call;
use App\Models\Contact;
use App\Services\Analyzer;
use App\Services\Brain;
use App\Support\Ws;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/** Test calls and chats in the browser, plus call/chat history, live calls, analytics and QA. */
class CallController extends Controller
{
    /** Start a web call or a chat with an agent. */
    public function start(Request $r)
    {
        $d = $r->validate(['agent_id' => 'required|integer', 'channel' => 'nullable|in:web_call,chat,phone_link', 'variables' => 'nullable|array', 'contact_id' => 'nullable|integer', 'test' => 'nullable|boolean', 'number' => 'nullable|string|max:20', 'campaign_id' => 'nullable|integer']);
        if (($d['channel'] ?? null) === 'phone_link') {
            // A real phone call on the user's own mobile, connected through Phone Link on this PC.
            // The voice service picks it up by its uid and sends the welcome line itself.
            $agent = Agent::where('workspace_id', Ws::id())->findOrFail($d['agent_id']);
            abort_unless(\App\Services\RemoteSpeech::awake($agent), 503, 'Modal is waking up for this agent. Please wait about 2 minutes, then press Call again.');
            $num = preg_replace('/[^0-9+]/', '', (string) ($d['number'] ?? ''));
            // Agents on Modal mark people who ask not to be called (see Analyzer): do not dial them again.
            abort_if($num && \App\Services\RemoteSpeech::for($agent) && ($agent->settings['security']['dnc'] ?? true)
                && Contact::where('workspace_id', $agent->workspace_id)->where('do_not_call', true)->where('phone', 'like', '%'.substr($num, -10))->exists(),
                422, 'This person asked not to be called. To allow calls again, change it in Contacts.');
            $call = Call::create([
                'uid' => 'call_'.Str::lower(Str::random(28)), 'workspace_id' => $agent->workspace_id, 'agent_id' => $agent->id, 'agent_version' => $agent->version,
                'channel' => 'phone_call', 'direction' => 'outbound', 'status' => 'registered', 'to_number' => $num ?: null,
                'variables' => array_merge($d['variables'] ?? [], ['via' => 'phone_link']), 'is_test' => $d['test'] ?? false, 'transcript' => [],
                'contact_id' => $num ? Contact::where('workspace_id', $agent->workspace_id)->where('phone', 'like', '%'.substr($num, -10))->value('id') : null,
                // a call made by a campaign (see CampaignController::next), so its result lands in the campaign report
                'campaign_id' => ! empty($d['campaign_id']) ? \App\Models\Campaign::where('workspace_id', $agent->workspace_id)->whereKey($d['campaign_id'])->value('id') : null,
            ]);

            return ['call' => $call->only('uid', 'channel', 'status')];
        }
        $agent = Agent::where('workspace_id', Ws::id())->findOrFail($d['agent_id']);
        $call = Call::create([
            'uid' => (($d['channel'] ?? 'web_call') === 'chat' ? 'chat_' : 'call_').Str::lower(Str::random(28)),
            'workspace_id' => $agent->workspace_id, 'agent_id' => $agent->id, 'agent_version' => $agent->version,
            'channel' => $d['channel'] ?? 'web_call', 'direction' => 'inbound', 'status' => 'ongoing', 'started_at' => now(),
            'variables' => $d['variables'] ?? [], 'contact_id' => isset($d['contact_id']) ? Contact::where('workspace_id', $agent->workspace_id)->find($d['contact_id'])?->id : null,
            'is_test' => $d['test'] ?? true, 'transcript' => [],
        ]);
        $welcome = Brain::welcome($agent, $call);
        if ($welcome) {
            $call->transcript = [['role' => 'agent', 'text' => $welcome, 't' => 0]];
            $call->save();
        }
        Analyzer::webhook($call, 'call_started');

        return ['call' => $call->only('uid', 'channel', 'status'), 'welcome' => $welcome, 'agent' => $agent->only('id', 'name', 'voice', 'language', 'pause_ms', 'settings', 'welcome_mode')];
    }

    /** The caller said (or typed) something: get the agent's answer. */
    public function turn(Request $r, Call $call)
    {
        abort_if($call->status !== 'ongoing', 409, 'This call has ended.');
        $text = trim($r->validate(['text' => 'required|string|max:4000'])['text']);
        $agent = $call->agent;
        $t = $call->started_at ? (int) ($call->started_at->diffInMilliseconds(now())) : 0;
        $res = Brain::reply($agent, $call, $text);
        $tr = $call->transcript ?? [];
        $tr[] = ['role' => 'user', 'text' => $text, 't' => $t];
        foreach ($res['actions'] as $a) {
            $tr[] = ['role' => 'action'] + $a + ['text' => static::actionText($a), 't' => $t];
        }
        if ($res['text'] !== '') {
            $tr[] = ['role' => 'agent', 'text' => $res['text'], 't' => $t + $res['latency_ms'], 'latency_ms' => $res['latency_ms']];
        }
        $lat = collect($tr)->whereNotNull('latency_ms')->avg('latency_ms');
        $call->update(['transcript' => $tr, 'tokens' => $call->tokens + $res['tokens'], 'latency_ms' => $lat ? (int) $lat : null]);
        $end = collect($res['actions'])->first(fn ($a) => in_array($a['type'], ['end_call', 'transfer_call', 'agent_transfer']));

        return [
            'reply' => $res['text'] ?: ($res['error'] ? 'Sorry, I had a problem answering. Could you say that again?' : ''),
            'actions' => $res['actions'], 'end' => $end ? $end['type'] : null, 'latency_ms' => $res['latency_ms'], 'error' => $res['error'],
            // the caller asked for this language: the voice service listens for it only
            'listen' => ($l = Brain::keptLanguage($agent, $call)) && $l['asked'] ? substr($l['code'], 0, 2) : null,
        ];
    }

    protected static function actionText(array $a): string
    {
        return match ($a['type']) {
            'end_call' => 'Agent ended the call',
            'transfer_call' => 'Agent transferred the call',
            'agent_transfer' => 'Agent handed over to another agent',
            'save' => "Saved {$a['key']} = {$a['value']}",
            'tool' => "Ran {$a['name']}",
            'send_sms' => 'Sent SMS: '.($a['value'] ?? ''),
            'book_meeting' => 'Meeting: '.($a['value'] ?? ''),
            'press_digit' => 'Pressed '.($a['value'] ?? ''),
            default => $a['type'],
        };
    }

    public function end(Request $r, Call $call)
    {
        if ($call->status === 'ongoing') {
            $reason = $r->input('reason', 'user_hangup');
            $call->update(['status' => 'ended', 'ended_at' => now(), 'end_reason' => $reason, 'duration_ms' => (int) $call->started_at->diffInMilliseconds(now())]);
            Analyzer::webhook($call, 'call_ended');
            Analyzer::run($call->fresh());
        }

        return $this->show($call->fresh());
    }

    public function index(Request $r)
    {
        $q = Call::where('workspace_id', Ws::id())->with('agent:id,name');
        $chat = $r->input('kind') === 'chat';
        $q->where('channel', $chat ? '=' : '!=', 'chat');
        foreach (['agent_id', 'status', 'direction', 'campaign_id'] as $f) {
            if ($r->filled($f)) {
                $q->where($f, $r->input($f));
            }
        }
        if ($r->filled('channel')) {
            $q->where('channel', $r->channel);
        }
        if ($r->filled('sentiment')) {
            $q->where('analysis->sentiment', $r->sentiment);
        }
        if ($r->filled('lead')) {
            $q->where('analysis->custom->lead_status', $r->lead);
        }
        if ($r->filled('successful')) {
            $q->whereRaw("(analysis->>'successful') = ?", [$r->successful === 'yes' ? 'true' : 'false']);
        }
        if ($r->filled('from')) {
            $q->where('created_at', '>=', \Carbon\Carbon::parse($r->from, 'Asia/Kolkata')->startOfDay()->utc());
        }
        if ($r->filled('to')) {
            $q->where('created_at', '<=', \Carbon\Carbon::parse($r->to, 'Asia/Kolkata')->endOfDay()->utc());
        }
        if ($r->filled('search')) {
            $s = '%'.$r->search.'%';
            $q->where(fn ($w) => $w->where('uid', 'ilike', $s)->orWhere('from_number', 'ilike', $s)->orWhere('to_number', 'ilike', $s));
        }
        if (! $r->boolean('include_tests', true)) {
            $q->where('is_test', false);
        }

        return $q->orderByDesc('id')->paginate(min(200, $r->integer('per_page', 50)));
    }

    public function show(Call $call)
    {
        return $call->load('agent:id,name,post_call', 'contact', 'campaign:id,name', 'phoneNumber:id,number,nickname');
    }

    public function destroy(Call $call)
    {
        $call->delete();

        return ['ok' => true];
    }

    public function reanalyze(Call $call)
    {
        Analyzer::run($call);

        return $this->show($call->fresh());
    }

    public function live()
    {
        return Call::where('workspace_id', Ws::id())->where('status', 'ongoing')->where('created_at', '>=', now()->subHours(3))->with('agent:id,name')->orderByDesc('id')->get();
    }

    public function analytics(Request $r)
    {
        $ws = Ws::id();
        $tz = 'Asia/Kolkata';
        $from = $r->filled('from') ? \Carbon\Carbon::parse($r->from, $tz)->startOfDay() : now($tz)->subDays(27)->startOfDay();
        $to = $r->filled('to') ? \Carbon\Carbon::parse($r->to, $tz)->endOfDay() : now($tz)->endOfDay();
        $chat = $r->input('kind') === 'chat';
        $q = Call::where('workspace_id', $ws)->where('channel', $chat ? '=' : '!=', 'chat')->whereBetween('created_at', [$from->copy()->utc(), $to->copy()->utc()]);
        if ($r->filled('agent_id')) {
            $q->where('agent_id', $r->agent_id);
        }
        $calls = $q->get(['id', 'created_at', 'duration_ms', 'latency_ms', 'status', 'end_reason', 'analysis', 'direction', 'channel', 'agent_id', 'cost']);
        $days = [];
        for ($d = $from->copy(); $d <= $to; $d->addDay()) {
            $days[$d->format('Y-m-d')] = ['day' => $d->format('Y-m-d'), 'calls' => 0, 'successful' => 0, 'duration' => 0, 'latency' => [], 'transfers' => 0, 'voicemail' => 0, 'picked' => 0];
        }
        foreach ($calls as $c) {
            $k = $c->created_at->copy()->setTimezone($tz)->format('Y-m-d');
            if (! isset($days[$k])) {
                continue;
            }
            $days[$k]['calls']++;
            $days[$k]['successful'] += ($c->analysis['successful'] ?? false) ? 1 : 0;
            $days[$k]['duration'] += $c->duration_ms;
            $c->latency_ms && $days[$k]['latency'][] = $c->latency_ms;
            $days[$k]['transfers'] += in_array($c->end_reason, ['transfer_call', 'agent_transfer']) ? 1 : 0;
            $days[$k]['voicemail'] += $c->end_reason === 'voicemail' ? 1 : 0;
            $days[$k]['picked'] += in_array($c->end_reason, ['no_answer', 'busy', 'failed']) ? 0 : 1;
        }
        $series = array_values(array_map(function ($d) {
            $n = max(1, $d['calls']);

            return ['day' => $d['day'], 'calls' => $d['calls'], 'success_rate' => $d['calls'] ? round(100 * $d['successful'] / $n) : 0, 'avg_duration_s' => $d['calls'] ? round($d['duration'] / $n / 1000) : 0,
                'avg_latency' => $d['latency'] ? (int) (array_sum($d['latency']) / count($d['latency'])) : 0, 'transfer_rate' => $d['calls'] ? round(100 * $d['transfers'] / $n) : 0,
                'voicemail_rate' => $d['calls'] ? round(100 * $d['voicemail'] / $n) : 0, 'pickup_rate' => $d['calls'] ? round(100 * $d['picked'] / $n) : 0];
        }, $days));
        $count = fn ($fn) => $calls->groupBy($fn)->map->count();

        return [
            'total' => $calls->count(),
            'total_duration_ms' => (int) $calls->sum('duration_ms'),
            'avg_duration_ms' => (int) $calls->avg('duration_ms'),
            'avg_latency_ms' => (int) $calls->whereNotNull('latency_ms')->avg('latency_ms'),
            'cost' => round($calls->sum('cost'), 2),
            'series' => $series,
            'successful' => $count(fn ($c) => ($c->analysis['successful'] ?? null) === null ? 'unknown' : (($c->analysis['successful']) ? 'successful' : 'unsuccessful')),
            'sentiment' => $count(fn ($c) => $c->analysis['sentiment'] ?? 'unknown'),
            'end_reason' => $count(fn ($c) => $c->end_reason ?? 'unknown'),
            'direction' => $count(fn ($c) => $c->channel === 'phone_call' ? ($c->direction ?? 'unknown') : $c->channel),
            'by_agent' => $calls->groupBy('agent_id')->map->count(),
        ];
    }

    /** Quality review over analysed calls. */
    public function qa(Request $r)
    {
        $calls = Call::where('workspace_id', Ws::id())->where('channel', '!=', 'chat')->whereNotNull('qa')->with('agent:id,name')->orderByDesc('id')->limit(500)->get(['id', 'uid', 'agent_id', 'created_at', 'qa', 'analysis', 'duration_ms']);
        $scored = $calls->filter(fn ($c) => isset($c->qa['score']));
        $total = Call::where('workspace_id', Ws::id())->where('channel', '!=', 'chat')->where('status', 'ended')->count();

        return [
            'analysed' => $scored->count(), 'total' => $total,
            'average_score' => $scored->count() ? round($scored->avg(fn ($c) => $c->qa['score']), 1) : null,
            'resolution_rate' => $scored->count() ? round(100 * $scored->filter(fn ($c) => $c->analysis['successful'] ?? false)->count() / $scored->count(), 1) : null,
            'issues' => $scored->flatMap(fn ($c) => $c->qa['issues'] ?? [])->countBy()->sortDesc()->take(10),
            'calls' => $calls->take(100)->values(),
        ];
    }
}
