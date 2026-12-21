<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Call;
use App\Models\PhoneNumber;
use App\Services\Analyzer;
use App\Services\Brain;
use App\Support\Conf;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/** Used only by the Peers AI voice service (peers-ai/voice), protected by VOICE_SECRET. */
class VoiceController extends Controller
{
    protected function guard(Request $r): void
    {
        $secret = (string) env('VOICE_SECRET', '');
        abort_if($secret === '' || ! hash_equals($secret, (string) $r->header('X-Voice-Secret')), 403);
    }

    /** A call connected: for outbound we already have the call; inbound creates one from the number dialled. */
    public function start(Request $r)
    {
        $this->guard($r);
        $d = $r->validate(['uid' => 'nullable|string', 'to' => 'nullable|string', 'from' => 'nullable|string', 'provider_call_id' => 'nullable|string']);
        $call = ! empty($d['uid']) ? Call::where('uid', $d['uid'])->first() : null;
        if (! $call) {
            $to = preg_replace('/[^0-9+]/', '', (string) ($d['to'] ?? ''));
            $phone = PhoneNumber::where('number', 'like', '%'.substr($to, -10))->whereNotNull('inbound_agent_id')->first();
            abort_if(! $phone, 404, 'No agent answers this number');
            $call = Call::create(['uid' => 'call_'.Str::lower(Str::random(28)), 'workspace_id' => $phone->workspace_id, 'agent_id' => $phone->inbound_agent_id,
                'agent_version' => $phone->inboundAgent?->version, 'channel' => 'phone_call', 'direction' => 'inbound', 'from_number' => $d['from'] ?? null, 'to_number' => $phone->number,
                'phone_number_id' => $phone->id, 'status' => 'registered', 'transcript' => [],
                'contact_id' => \App\Models\Contact::where('workspace_id', $phone->workspace_id)->where('phone', 'like', '%'.substr((string) ($d['from'] ?? 'x'), -10))->value('id')]);
        }
        $agent = $call->agent;
        $call->update(['status' => 'ongoing', 'started_at' => now(), 'variables' => array_merge($call->variables ?? [], array_filter(['provider_call_id' => $d['provider_call_id'] ?? null]))]);
        $welcome = Brain::welcome($agent, $call);
        if ($welcome) {
            $call->update(['transcript' => [['role' => 'agent', 'text' => $welcome, 't' => 0]]]);
        }
        Analyzer::webhook($call, 'call_started');
        $ws = $call->workspace_id;

        $speech = \App\Services\RemoteSpeech::for($agent); // hearing and voice on a rented GPU, only for agents set to it

        return [
            'uid' => $call->uid, 'welcome' => $welcome, 'language' => $agent->language, 'voice' => $agent->voice, 'pause_ms' => $agent->pause_ms,
            'settings' => $agent->settings, 'speech' => $speech, 'stt' => ($speech ? ['provider' => 'local'] : []) + Conf::get('voice.stt', ['provider' => 'deepgram'], $ws) + ['key' => Conf::secret(Conf::get('voice.stt_key', null, $ws))],
            'tts' => ($speech ? ['provider' => 'local'] : []) + Conf::get('voice.tts', ['provider' => 'deepgram'], $ws) + ['key' => Conf::secret(Conf::get('voice.tts_key', null, $ws))],
            'sarvam_key' => Conf::secret(Conf::get('voice.sarvam_key', null, $ws)),
            'transfer_number' => collect($agent->functions ?? [])->firstWhere('type', 'transfer_call')['number'] ?? null,
        ];
    }

    /** Called right after start: gets the model ready so the first reply is quick. */
    public function warm(Request $r, Call $call)
    {
        $this->guard($r);
        Brain::warm($call->agent, $call);

        return ['ok' => true];
    }

    public function turn(Request $r, Call $call)
    {
        $this->guard($r);

        return app(CallController::class)->turn($r, $call);
    }

    /** The voice service uploads the whole call as a WAV file when it ends. */
    public function recording(Request $r, Call $call)
    {
        $this->guard($r);
        if (($call->agent?->settings['security']['storage'] ?? 'everything') !== 'everything') {
            return ['ok' => false, 'skipped' => 'this agent keeps no recordings'];
        }
        $wav = $r->getContent();
        abort_if(strlen($wav) < 44 || substr($wav, 0, 4) !== 'RIFF', 422, 'not a WAV file');
        \Illuminate\Support\Facades\Storage::disk('local')->put("recordings/{$call->uid}.wav", $wav);
        $call->update(['recording_path' => "/api/recordings/{$call->uid}"]);

        return ['ok' => true, 'url' => $call->recording_path];
    }

    public function play(string $uid)
    {
        $path = "recordings/{$uid}.wav";
        abort_unless(\Illuminate\Support\Facades\Storage::disk('local')->exists($path), 404);

        return response()->file(\Illuminate\Support\Facades\Storage::disk('local')->path($path), ['Content-Type' => 'audio/wav']);
    }

    public function end(Request $r, Call $call)
    {
        $this->guard($r);
        if (in_array($call->status, ['registered', 'ongoing'])) {
            $reason = $r->input('reason', 'user_hangup');
            $call->update(['status' => 'ended', 'ended_at' => now(), 'end_reason' => $reason, 'recording_path' => $r->input('recording_url') ?: $call->recording_path,
                'duration_ms' => $call->started_at ? (int) $call->started_at->diffInMilliseconds(now()) : 0]);
            Analyzer::webhook($call, 'call_ended');
            if ($call->started_at) {
                Analyzer::run($call->fresh());
            }
        }

        return ['ok' => true];
    }
}
