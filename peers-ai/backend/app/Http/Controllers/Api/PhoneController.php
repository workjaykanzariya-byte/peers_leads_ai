<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\PhoneNumber;
use App\Services\Telephony;
use App\Support\Ws;
use Illuminate\Http\Request;

class PhoneController extends Controller
{
    public const PROVIDERS = ['twilio', 'plivo', 'exotel', 'telnyx', 'vonage', 'sip'];

    public function index(Request $r)
    {
        $q = PhoneNumber::where('workspace_id', Ws::id())->with('inboundAgent:id,name', 'outboundAgent:id,name')->orderBy('id');
        if ($r->filled('search')) {
            $q->where(fn ($w) => $w->where('number', 'ilike', "%{$r->search}%")->orWhere('nickname', 'ilike', "%{$r->search}%"));
        }

        return $q->get()->map(fn ($p) => $p->toArray() + ['has_credentials' => ! empty($p->credentials), 'campaigns' => \App\Models\Campaign::where('phone_number_id', $p->id)->whereIn('status', ['running', 'scheduled'])->pluck('name')]);
    }

    protected function rules(bool $new): array
    {
        return [
            'number' => ($new ? 'required' : 'sometimes').'|string|max:20|regex:/^\+?[0-9 ()-]{6,20}$/',
            'nickname' => 'nullable|string|max:80',
            'provider' => ($new ? 'required' : 'sometimes').'|in:'.implode(',', self::PROVIDERS),
            'credentials' => 'nullable|array',
            'inbound_agent_id' => 'nullable|integer', 'outbound_agent_id' => 'nullable|integer',
            'settings' => 'nullable|array',
        ];
    }

    public static function e164(string $n): string
    {
        $d = preg_replace('/[^0-9+]/', '', $n);
        if (! str_starts_with($d, '+')) {
            $d = strlen($d) === 10 ? '+91'.$d : '+'.$d;
        }

        return $d;
    }

    public function store(Request $r)
    {
        $d = $r->validate($this->rules(true));
        $d['number'] = static::e164($d['number']);
        $d['credentials'] = array_filter($d['credentials'] ?? []);

        return PhoneNumber::create($d + ['workspace_id' => Ws::id()]);
    }

    public function update(Request $r, PhoneNumber $phone)
    {
        $d = $r->validate($this->rules(false));
        if (isset($d['number'])) {
            $d['number'] = static::e164($d['number']);
        }
        if (array_key_exists('credentials', $d)) {
            // Blank secret fields keep the saved value.
            $d['credentials'] = array_merge($phone->credentials ?? [], array_filter($d['credentials'] ?? [], fn ($v) => $v !== null && $v !== ''));
        }
        $phone->update($d);

        return $phone->fresh()->load('inboundAgent:id,name', 'outboundAgent:id,name');
    }

    public function destroy(PhoneNumber $phone)
    {
        $phone->delete();

        return ['ok' => true];
    }

    /** Check the provider login works. */
    public function test(PhoneNumber $phone)
    {
        return Telephony::check($phone);
    }

    /** Ring a number with this phone number's outbound agent. */
    public function call(Request $r, PhoneNumber $phone)
    {
        $d = $r->validate(['to' => 'required|string|max:20', 'agent_id' => 'nullable|integer', 'variables' => 'nullable|array']);

        return Telephony::dial($phone, static::e164($d['to']), $d['agent_id'] ?? $phone->outbound_agent_id, $d['variables'] ?? []);
    }
}
