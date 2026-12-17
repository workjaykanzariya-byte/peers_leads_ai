<?php

namespace App\Support;

use App\Models\Setting;
use Illuminate\Support\Facades\Crypt;

/** Workspace settings for Peers AI (ai_settings). Secrets are stored encrypted. */
class Conf
{
    public static function get(string $key, $default = null, ?int $ws = null)
    {
        $row = Setting::where('workspace_id', $ws ?? Ws::id())->where('key', $key)->first();

        return $row ? $row->value : $default;
    }

    public static function put(string $key, $value, ?int $ws = null): void
    {
        Setting::updateOrCreate(['workspace_id' => $ws ?? Ws::id(), 'key' => $key], ['value' => $value]);
    }

    public static function secret(?string $enc): ?string
    {
        if (! $enc) {
            return null;
        }
        try {
            return Crypt::decryptString($enc);
        } catch (\Throwable) {
            return null;
        }
    }

    public static function seal(?string $plain): ?string
    {
        return $plain ? Crypt::encryptString($plain) : null;
    }

    /** LLM providers. Local Ollama is always there. */
    public static function providers(?int $ws = null): array
    {
        $list = static::get('llm.providers', [], $ws) ?: [];
        array_unshift($list, [
            'id' => 'ollama', 'name' => 'Local (Ollama on this computer)', 'type' => 'ollama',
            'base_url' => env('OLLAMA_URL', 'http://127.0.0.1:11434'), 'builtin' => true,
        ]);
        // The Sarvam key saved under Calling also answers callers in Indian languages (unless a Sarvam provider is already added).
        $sarvam = static::get('voice.sarvam_key', null, $ws);
        if ($sarvam && ! collect($list)->contains(fn ($p) => str_contains(strtolower($p['base_url'] ?? ''), 'sarvam'))) {
            $list[] = ['id' => 'sarvam', 'name' => 'Sarvam (Indian languages)', 'type' => 'openai', 'base_url' => 'https://api.sarvam.ai/v1', 'api_key' => $sarvam, 'builtin' => true];
        }

        return $list;
    }

    public static function provider(string $id, ?int $ws = null): ?array
    {
        foreach (static::providers($ws) as $p) {
            if ($p['id'] === $id) {
                return $p;
            }
        }

        return null;
    }
}
