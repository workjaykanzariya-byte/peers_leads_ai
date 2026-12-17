<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ApiKey;
use App\Models\Call;
use App\Services\Llm;
use App\Support\Conf;
use App\Support\Ws;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class SettingsController extends Controller
{
    public function show()
    {
        $ws = Ws::id();

        return [
            'company' => Conf::get('company.name', ''),
            'providers' => collect(Conf::providers($ws))->map(fn ($p) => collect($p)->except('api_key')->all() + ['has_key' => ! empty($p['api_key'])]),
            'webhook' => Conf::get('webhook', ['url' => '', 'timeout' => 5]),
            'voice' => ['public_url' => Conf::get('voice.public_url', ''), 'stt' => Conf::get('voice.stt', ['provider' => 'deepgram']), 'tts' => Conf::get('voice.tts', ['provider' => 'deepgram']), 'has_stt_key' => (bool) Conf::get('voice.stt_key'), 'has_tts_key' => (bool) Conf::get('voice.tts_key'), 'has_sarvam_key' => (bool) Conf::get('voice.sarvam_key')],
            'limits' => Conf::get('limits', ['concurrency' => 5, 'max_tokens' => 8192]),
            'compliance' => Conf::get('compliance', ['national_dnc' => false, 'calling_hours' => ['start' => '09:00', 'end' => '21:00']]),
            'usage' => ['minutes_this_month' => round(Call::where('workspace_id', $ws)->where('created_at', '>=', now()->startOfMonth())->sum('duration_ms') / 60000, 1), 'calls_this_month' => Call::where('workspace_id', $ws)->where('created_at', '>=', now()->startOfMonth())->count()],
            'keys' => ApiKey::where('workspace_id', $ws)->orderByDesc('id')->get(),
        ];
    }

    public function update(Request $r)
    {
        $d = $r->validate([
            'company' => 'sometimes|nullable|string|max:120', 'webhook' => 'sometimes|array', 'webhook.url' => 'nullable|url', 'limits' => 'sometimes|array', 'compliance' => 'sometimes|array',
            'voice' => 'sometimes|array', 'voice.public_url' => 'nullable|url', 'voice.stt_key' => 'nullable|string', 'voice.tts_key' => 'nullable|string', 'voice.sarvam_key' => 'nullable|string',
        ]);
        isset($d['company']) && Conf::put('company.name', $d['company']);
        foreach (['webhook', 'limits', 'compliance'] as $k) {
            isset($d[$k]) && Conf::put($k, $d[$k]);
        }
        if (isset($d['voice'])) {
            array_key_exists('public_url', $d['voice']) && Conf::put('voice.public_url', $d['voice']['public_url']);
            isset($d['voice']['stt']) && Conf::put('voice.stt', $d['voice']['stt']);
            isset($d['voice']['tts']) && Conf::put('voice.tts', $d['voice']['tts']);
            ! empty($d['voice']['stt_key']) && Conf::put('voice.stt_key', Conf::seal($d['voice']['stt_key']));
            ! empty($d['voice']['tts_key']) && Conf::put('voice.tts_key', Conf::seal($d['voice']['tts_key']));
            ! empty($d['voice']['sarvam_key']) && Conf::put('voice.sarvam_key', Conf::seal($d['voice']['sarvam_key']));
        }

        return $this->show();
    }

    /** Add or change an OpenAI-compatible model provider (Groq, Gemini, OpenAI, OpenRouter...). */
    public function saveProvider(Request $r)
    {
        $d = $r->validate(['id' => 'nullable|string|max:40', 'name' => 'required|string|max:80', 'base_url' => 'required|url', 'api_key' => 'nullable|string|max:500', 'models' => 'nullable|array']);
        $list = Conf::get('llm.providers', []) ?: [];
        $id = $d['id'] ?: Str::slug($d['name']).'-'.Str::lower(Str::random(4));
        abort_if($id === 'ollama', 422, 'That one is built in.');
        $old = collect($list)->firstWhere('id', $id);
        $row = ['id' => $id, 'name' => $d['name'], 'type' => 'openai', 'base_url' => $d['base_url'], 'models' => array_values(array_filter($d['models'] ?? [])),
            'api_key' => ! empty($d['api_key']) ? Conf::seal($d['api_key']) : ($old['api_key'] ?? null)];
        $list = collect($list)->reject(fn ($p) => $p['id'] === $id)->push($row)->values()->all();
        Conf::put('llm.providers', $list);
        $models = Llm::models($row);

        return ['provider' => collect($row)->except('api_key')->all() + ['has_key' => ! empty($row['api_key'])], 'models' => $models, 'ok' => count($models) > 0];
    }

    public function deleteProvider(string $id)
    {
        Conf::put('llm.providers', collect(Conf::get('llm.providers', []) ?: [])->reject(fn ($p) => $p['id'] === $id)->values()->all());

        return $this->show();
    }

    public function testProvider(Request $r)
    {
        $d = $r->validate(['provider' => 'required|string', 'model' => 'required|string']);
        $res = Llm::chat([['role' => 'user', 'content' => 'Reply with just: OK']], ['provider' => $d['provider'], 'model' => $d['model'], 'timeout' => 60]);

        return ['ok' => ! $res['error'] && $res['text'] !== '', 'reply' => $res['text'], 'ms' => $res['ms'], 'error' => $res['error']];
    }

    public function createKey(Request $r)
    {
        $d = $r->validate(['name' => 'required|string|max:80', 'kind' => 'nullable|in:secret,public']);
        $plain = ($d['kind'] ?? 'secret') === 'public' ? 'pai_pub_'.Str::random(32) : 'pai_'.Str::random(40);
        $k = ApiKey::create(['workspace_id' => Ws::id(), 'name' => $d['name'], 'kind' => $d['kind'] ?? 'secret', 'key_hash' => hash('sha256', $plain), 'last4' => substr($plain, -4)]);

        return ['key' => $k, 'plain' => $plain];
    }

    public function deleteKey(ApiKey $key)
    {
        $key->delete();

        return ['ok' => true];
    }
}
