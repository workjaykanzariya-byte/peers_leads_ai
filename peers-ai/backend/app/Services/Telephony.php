<?php

namespace App\Services;

use App\Models\Agent;
use App\Models\Call;
use App\Models\PhoneNumber;
use App\Support\Conf;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

/**
 * Real phone calls. The provider rings the number; its audio stream goes to our voice service
 * (peers-ai/voice), which turns speech to text, asks the Brain, and speaks the answer back.
 * Needs: provider credentials on the phone number and a public address for the voice service.
 */
class Telephony
{
    public static function voiceUrl(int $ws): ?string
    {
        return rtrim((string) (Conf::get('voice.public_url', '', $ws) ?: env('VOICE_PUBLIC_URL', '')), '/') ?: null;
    }

    public static function check(PhoneNumber $p): array
    {
        $c = $p->credentials ?? [];
        try {
            return match ($p->provider) {
                'twilio' => ($r = Http::withBasicAuth($c['account_sid'] ?? '', $c['auth_token'] ?? '')->get("https://api.twilio.com/2010-04-01/Accounts/{$c['account_sid']}.json"))->successful()
                    ? ['ok' => true, 'message' => 'Twilio login works ('.$r->json('friendly_name').').'] : ['ok' => false, 'message' => 'Twilio said: '.($r->json('message') ?? $r->status())],
                'plivo' => ($r = Http::withBasicAuth($c['auth_id'] ?? '', $c['auth_token'] ?? '')->get("https://api.plivo.com/v1/Account/{$c['auth_id']}/"))->successful()
                    ? ['ok' => true, 'message' => 'Plivo login works.'] : ['ok' => false, 'message' => 'Plivo said: '.($r->json('error') ?? $r->status())],
                'exotel' => ($r = Http::withBasicAuth($c['api_key'] ?? '', $c['api_token'] ?? '')->get('https://'.($c['subdomain'] ?? 'api.exotel.com')."/v1/Accounts/{$c['account_sid']}.json"))->successful()
                    ? ['ok' => true, 'message' => 'Exotel login works.'] : ['ok' => false, 'message' => 'Exotel said: '.$r->status()],
                default => ['ok' => ! empty($c['termination_uri']), 'message' => ! empty($c['termination_uri']) ? 'SIP details saved. A live test needs the voice service running.' : 'Add the termination URI first.'],
            };
        } catch (\Throwable $e) {
            return ['ok' => false, 'message' => $e->getMessage()];
        }
    }

    /** Start an outbound phone call. Returns the call record or an explanation of what is missing. */
    public static function dial(PhoneNumber $p, string $to, ?int $agentId, array $vars = [], ?int $contactId = null, ?int $campaignId = null): array
    {
        $agent = $agentId ? Agent::where('workspace_id', $p->workspace_id)->find($agentId) : null;
        if (! $agent) {
            return ['ok' => false, 'message' => 'Pick an outbound agent for this number first.'];
        }
        $voice = static::voiceUrl($p->workspace_id);
        if (! $voice) {
            return ['ok' => false, 'message' => 'Real phone calls need the voice service and a public address for it (Settings → Calling). Use the web call test for now.'];
        }
        $call = Call::create(['uid' => 'call_'.Str::lower(Str::random(28)), 'workspace_id' => $p->workspace_id, 'agent_id' => $agent->id, 'agent_version' => $agent->version,
            'channel' => 'phone_call', 'direction' => 'outbound', 'from_number' => $p->number, 'to_number' => $to, 'status' => 'registered', 'variables' => $vars,
            'contact_id' => $contactId, 'campaign_id' => $campaignId, 'phone_number_id' => $p->id, 'transcript' => []]);
        $c = $p->credentials ?? [];
        $answerUrl = $voice.'/answer/'.$p->provider.'/'.$call->uid;
        try {
            $ok = false;
            $err = null;
            if ($p->provider === 'twilio') {
                $r = Http::asForm()->withBasicAuth($c['account_sid'] ?? '', $c['auth_token'] ?? '')->post("https://api.twilio.com/2010-04-01/Accounts/{$c['account_sid']}/Calls.json", [
                    'To' => $to, 'From' => $p->number, 'Url' => $answerUrl, 'StatusCallback' => $voice.'/status/'.$call->uid, 'Timeout' => (int) ($agent->settings['call']['ring_s'] ?? 30),
                    'MachineDetection' => ($agent->settings['call']['voicemail'] ?? false) ? 'Enable' : null,
                ]);
                $ok = $r->successful();
                $err = $r->json('message');
            } elseif ($p->provider === 'plivo') {
                $r = Http::withBasicAuth($c['auth_id'] ?? '', $c['auth_token'] ?? '')->post("https://api.plivo.com/v1/Account/{$c['auth_id']}/Call/", [
                    'from' => ltrim($p->number, '+'), 'to' => ltrim($to, '+'), 'answer_url' => $answerUrl, 'answer_method' => 'POST', 'hangup_url' => $voice.'/status/'.$call->uid, 'ring_timeout' => (int) ($agent->settings['call']['ring_s'] ?? 30),
                ]);
                $ok = $r->successful();
                $err = $r->json('error');
            } elseif ($p->provider === 'exotel') {
                $r = Http::asForm()->withBasicAuth($c['api_key'] ?? '', $c['api_token'] ?? '')->post('https://'.($c['subdomain'] ?? 'api.exotel.com')."/v1/Accounts/{$c['account_sid']}/Calls/connect.json", [
                    'From' => $to, 'CallerId' => $p->number, 'Url' => 'http://my.exotel.com/'.$c['account_sid'].'/exoml/start_voice/'.($c['app_id'] ?? ''), 'CustomField' => $call->uid, 'StatusCallback' => $voice.'/status/'.$call->uid,
                ]);
                $ok = $r->successful();
                $err = $r->body();
            } else {
                $r = Http::timeout(10)->post($voice.'/dial', ['uid' => $call->uid, 'to' => $to, 'from' => $p->number, 'sip' => $c]);
                $ok = $r->successful();
                $err = $r->json('error');
            }
            if (! $ok) {
                $call->update(['status' => 'error', 'end_reason' => 'dial_failed', 'analysis' => ['summary' => 'The provider refused the call: '.$err]]);

                return ['ok' => false, 'message' => 'The provider refused the call: '.$err, 'call' => $call->uid];
            }

            return ['ok' => true, 'message' => 'Ringing '.$to, 'call' => $call->uid];
        } catch (\Throwable $e) {
            $call->update(['status' => 'error', 'end_reason' => 'dial_failed']);

            return ['ok' => false, 'message' => $e->getMessage()];
        }
    }
}
