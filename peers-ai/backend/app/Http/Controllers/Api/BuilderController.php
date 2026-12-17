<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\BuilderChat;
use App\Services\Builder;
use App\Support\Ws;
use Illuminate\Http\Request;

/** Home page assistant: website → questions → ready agent. Chats are saved so you can come back to them. */
class BuilderController extends Controller
{
    public function index(Request $r)
    {
        return BuilderChat::where('workspace_id', Ws::id())->where('user_id', $r->user()->id)->orderByDesc('updated_at')->get(['id', 'title', 'updated_at']);
    }

    public function show(BuilderChat $chat)
    {
        return $chat;
    }

    public function store(Request $r)
    {
        return BuilderChat::create(['workspace_id' => Ws::id(), 'user_id' => $r->user()->id, 'title' => 'New chat', 'messages' => [['role' => 'assistant', 'kind' => 'ask_site', 'text' => 'Share your website and I will build a ready-to-use voice agent from it. You can also just describe your business.']], 'state' => ['step' => 'site']]);
    }

    public function destroy(BuilderChat $chat)
    {
        $chat->delete();

        return ['ok' => true];
    }

    /** One step of the conversation. */
    public function send(Request $r, BuilderChat $chat)
    {
        $d = $r->validate(['text' => 'nullable|string|max:4000', 'goal' => 'nullable|string|max:400', 'language' => 'nullable|string|max:10']);
        $msgs = $chat->messages ?? [];
        $state = $chat->state ?? ['step' => 'site'];
        $ws = Ws::id();
        $text = trim($d['text'] ?? '');

        if ($state['step'] === 'site') {
            $msgs[] = ['role' => 'user', 'text' => $text];
            $isUrl = preg_match('#^(https?://)?[\w-]+(\.[\w-]+)+(/\S*)?$#i', $text);
            if ($isUrl) {
                $info = Builder::readSite($ws, $text);
                if (! $info['ok']) {
                    $msgs[] = ['role' => 'assistant', 'kind' => 'ask_site', 'text' => $info['error']];
                    $chat->update(['messages' => $msgs]);

                    return $chat;
                }
                $chat->title = $info['business_name'] ?: $text;
            } else {
                $info = ['ok' => true, 'business_name' => \App\Support\Conf::get('company.name', 'Your business'), 'about' => $text, 'facts' => [], 'missing' => [], 'knowledge_base_id' => null, 'pages' => 0];
                $chat->title = mb_substr($text, 0, 40);
            }
            $state = ['step' => 'goal'] + $info;
            $msgs[] = ['role' => 'assistant', 'kind' => 'ask_goal', 'text' => ($info['pages'] ? "I read {$info['pages']} ".($info['pages'] === 1 ? 'page' : 'pages')." of your website. " : '').trim($info['about'])."\n\nWhat should your agent do on calls?", 'goals' => Builder::GOALS];
        } elseif ($state['step'] === 'goal') {
            $goal = $d['goal'] ?? 'other';
            $msgs[] = ['role' => 'user', 'text' => Builder::GOALS[$goal] ?? ($text ?: 'Other')];
            $agent = Builder::makeAgent($ws, $state + ['goal' => $goal, 'goal_text' => $text, 'language' => $d['language'] ?? 'en-IN'], $r->user()->id);
            $fields = collect($agent->post_call)->reject(fn ($f) => ! empty($f['builtin']))->pluck('key')->implode(', ');
            $msgs[] = ['role' => 'assistant', 'kind' => 'built', 'agent_id' => $agent->id, 'agent_name' => $agent->name,
                'text' => "Your agent **{$agent->name}** is ready.\n\n- It opens with: \"{$agent->welcome_message}\"\n- It answers from ".($state['knowledge_base_id'] ? 'your website (saved as a knowledge base)' : 'what you told me')."\n- After each call it records: summary, success, mood".($fields ? ", $fields" : '').(count($state['missing'] ?? []) ? "\n\nNot on your website, so the agent will not quote it: ".implode('; ', array_slice($state['missing'], 0, 4)).'.' : '')."\n\nNext: open the agent and press Test to talk to it in your browser."];
            $state['step'] = 'done';
            $state['agent_id'] = $agent->id;
        } else {
            $msgs[] = ['role' => 'user', 'text' => $text];
            $msgs[] = ['role' => 'assistant', 'kind' => 'done', 'text' => 'This agent is built. Open it to change anything, or start a new chat to build another one.', 'agent_id' => $state['agent_id'] ?? null];
        }
        $chat->update(['messages' => $msgs, 'state' => $state, 'title' => $chat->title]);

        return $chat;
    }
}
