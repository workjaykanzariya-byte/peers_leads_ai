<?php

namespace App\Services;

use App\Models\Agent;
use App\Support\Conf;
use Illuminate\Support\Facades\Http;

/**
 * Hearing and voice on a rented GPU (Modal) for agents with settings.speech_provider = a provider id.
 * Every other agent gets null and keeps using the speech models on this PC.
 */
class RemoteSpeech
{
    /** @return array{url:string, key:?string}|null */
    public static function for(?Agent $agent): ?array
    {
        $id = $agent?->settings['speech_provider'] ?? null;
        $p = $id ? Conf::provider($id, $agent->workspace_id) : null;

        return $p ? ['url' => $p['speech_url'] ?? preg_replace('#/v1/?$#', '', $p['base_url']), 'key' => Conf::secret($p['api_key'] ?? null)] : null;
    }

    /** Is it ready for a call? Asking also wakes it up (it sleeps when nobody calls, to save money). */
    public static function awake(Agent $agent): bool
    {
        if (! $s = static::for($agent)) {
            return true;
        }
        try {
            return Http::timeout(6)->withToken($s['key'] ?? '')->get($s['url'].'/health')->successful();
        } catch (\Throwable) {
            return false;
        }
    }
}
