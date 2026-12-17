<?php

namespace App\Services;

use App\Models\Integration;
use Illuminate\Support\Facades\Http;

/** Sends events to Slack and generic webhooks configured under Integrations. */
class Notifier
{
    public static function event(int $workspaceId, string $event, array $data, ?string $slackText = null): void
    {
        $integrations = Integration::where('workspace_id', $workspaceId)->where('enabled', true)->get();
        foreach ($integrations as $i) {
            $cfg = $i->config ?? [];
            try {
                if ($i->provider === 'slack' && $slackText && ! empty($cfg['webhook_url'])) {
                    Http::timeout(8)->post($cfg['webhook_url'], ['text' => $slackText]);
                }
                if ($i->provider === 'webhook' && ! empty($cfg['url'])) {
                    $events = $cfg['events'] ?? [];
                    if (! $events || in_array($event, $events)) {
                        Http::timeout(8)->post($cfg['url'], ['event' => $event, 'data' => $data, 'sent_at' => now()->toIso8601String()]);
                    }
                }
                if ($i->provider === 'hubspot' && ! empty($cfg['token']) && in_array($event, ['reply.received', 'lead.interested'])) {
                    HubspotSync::pushContact($cfg['token'], $data['contact'] ?? []);
                }
            } catch (\Throwable $e) {
                // never let an integration failure stop the engine
            }
        }
    }
}
