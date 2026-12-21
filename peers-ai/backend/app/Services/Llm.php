<?php

namespace App\Services;

use App\Support\Conf;
use Illuminate\Support\Facades\Http;

/**
 * The agent brain's model layer. Local Ollama by default; any OpenAI-compatible API
 * (Groq, Gemini, OpenAI, OpenRouter...) when a provider is added in Settings.
 */
class Llm
{
    public const DEFAULT = ['provider' => 'ollama', 'model' => 'llama3.2', 'temperature' => 0.2];

    /** @return array{text:string, tokens:int, ms:int, error:?string} */
    public static function chat(array $messages, array $opt = [], ?int $ws = null): array
    {
        $opt += static::DEFAULT;
        $p = Conf::provider($opt['provider'], $ws) ?? Conf::provider('ollama', $ws);
        $t0 = microtime(true);
        try {
            if ($p['type'] === 'ollama') {
                $r = Http::timeout($opt['timeout'] ?? 120)->post(rtrim($p['base_url'], '/').'/api/chat', array_filter([
                    'model' => $opt['model'],
                    'messages' => $messages,
                    'stream' => false,
                    'think' => str_starts_with($opt['model'], 'qwen3') ? false : null,
                    'format' => ($opt['json'] ?? false) ? 'json' : null,
                    'options' => array_filter(['temperature' => (float) $opt['temperature'], 'num_ctx' => $opt['num_ctx'] ?? 8192, 'num_predict' => $opt['num_predict'] ?? null], fn ($v) => $v !== null),
                    'keep_alive' => '30m',
                ], fn ($v) => $v !== null));
                $r->throw();
                $text = $r->json('message.content') ?? '';
                $tokens = (int) $r->json('prompt_eval_count') + (int) $r->json('eval_count');
            } else {
                $body = [
                    'model' => $opt['model'],
                    'messages' => $messages,
                    'temperature' => (float) $opt['temperature'],
                ];
                if ($opt['json'] ?? false) {
                    $body['response_format'] = ['type' => 'json_object'];
                }
                $body += $p['extra'] ?? []; // extra request options saved with a provider (e.g. Modal: no "thinking" step)
                $r = Http::timeout($opt['timeout'] ?? 60)->withToken(Conf::secret($p['api_key'] ?? null) ?? '')
                    ->post(rtrim($p['base_url'], '/').'/chat/completions', $body);
                $r->throw();
                $text = $r->json('choices.0.message.content') ?? '';
                $tokens = (int) $r->json('usage.total_tokens');
            }
            $text = trim(preg_replace('/<think>.*?<\/think>/s', '', $text));

            return ['text' => $text, 'tokens' => $tokens, 'ms' => (int) ((microtime(true) - $t0) * 1000), 'error' => null];
        } catch (\Throwable $e) {
            return ['text' => '', 'tokens' => 0, 'ms' => (int) ((microtime(true) - $t0) * 1000), 'error' => $e->getMessage()];
        }
    }

    /** Ask for JSON and decode it (tolerates code fences and extra text). */
    public static function json(array $messages, array $opt = [], ?int $ws = null): ?array
    {
        $r = static::chat($messages, $opt + ['json' => true, 'temperature' => 0.1], $ws);
        $t = $r['text'];
        if (preg_match('/\{.*\}/s', $t, $m)) {
            $t = $m[0];
        }
        $d = json_decode($t, true);

        return is_array($d) ? $d : null;
    }

    /** Embedding vector from local Ollama (null when unavailable). */
    public static function embed(string $text): ?array
    {
        try {
            $r = Http::timeout(60)->post(rtrim(env('OLLAMA_URL', 'http://127.0.0.1:11434'), '/').'/api/embed', [
                'model' => env('EMBED_MODEL', 'qwen3-embedding:0.6b'), 'input' => mb_substr($text, 0, 6000), 'keep_alive' => '30m',
            ]);

            return $r->successful() ? ($r->json('embeddings.0') ?: null) : null;
        } catch (\Throwable) {
            return null;
        }
    }

    /** Models a provider offers (live list for Ollama). */
    public static function models(array $p): array
    {
        try {
            if ($p['type'] === 'ollama') {
                return collect(Http::timeout(5)->get(rtrim($p['base_url'], '/').'/api/tags')->json('models') ?? [])
                    ->pluck('name')->reject(fn ($n) => str_contains($n, 'embed'))->values()->all();
            }
            if (! empty($p['models'])) {
                return $p['models'];
            }
            $r = Http::timeout(8)->withToken(Conf::secret($p['api_key'] ?? null) ?? '')->get(rtrim($p['base_url'], '/').'/models');

            return collect($r->json('data') ?? [])->pluck('id')->values()->all();
        } catch (\Throwable) {
            return $p['models'] ?? [];
        }
    }
}
