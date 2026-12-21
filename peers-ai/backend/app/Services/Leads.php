<?php

namespace App\Services;

use App\Models\Call;
use App\Models\CampaignContact;
use App\Models\Contact;

/** Every person who was called becomes a lead, and each finished call updates where that lead stands. */
class Leads
{
    /** What a person can tell the company, in the order the screens show it. */
    public const STATUSES = ['new', 'interested', 'call_back', 'not_interested', 'do_not_call', 'wrong_number', 'no_answer', 'unclear'];

    /** A call that says little does not hide what an earlier call found out. */
    protected const WEAK = ['new', 'no_answer', 'unclear'];

    public static function phoneKey(?string $n): string
    {
        return substr(preg_replace('/\D/', '', (string) $n), -10);
    }

    public static function findOrMake(int $ws, string $phone, ?string $name = null): Contact
    {
        $key = static::phoneKey($phone);
        $c = strlen($key) === 10 ? Contact::where('workspace_id', $ws)->where('phone', 'like', '%'.$key)->first() : null;
        if ($c) {
            if ($name && ! $c->first_name) {
                $c->update(static::splitName($name));
            }

            return $c;
        }

        return Contact::create(['workspace_id' => $ws, 'phone' => \App\Http\Controllers\Api\PhoneController::e164($phone), 'status' => 'new'] + ($name ? static::splitName($name) : []));
    }

    public static function splitName(string $name): array
    {
        $name = trim(preg_replace('/[^\pL\pM\s.\'-]/u', ' ', $name));
        $first = strtok($name, ' ') ?: null;

        return array_filter(['first_name' => $first, 'last_name' => trim(mb_substr($name, mb_strlen((string) $first))) ?: null]);
    }

    /** "Rahul Shah, 98765 43210" lines (or a number alone) into [name, phone] pairs. */
    public static function parseLines(string $text): array
    {
        $out = [];
        foreach (preg_split('/\r?\n/', $text) as $l) {
            if (! preg_match('/\+?\d[\d\s-]{8,}\d/', $l, $m)) {
                continue;
            }
            $num = preg_replace('/[\s-]/', '', $m[0]);
            $name = trim(str_replace($m[0], '', $l), " \t,;|-");
            $out[static::phoneKey($num)] = ['phone' => $num, 'name' => $name];
        }

        return array_values($out);
    }

    /** Called by the call analyzer when a call's notes are ready. */
    public static function fromCall(Call $call): void
    {
        if ($call->is_test || $call->channel === 'chat') {
            return;
        }
        $num = $call->direction === 'outbound' ? $call->to_number : $call->from_number;
        $contact = $call->contact ?? ($num ? static::findOrMake($call->workspace_id, $num, $call->variables['name'] ?? null) : null);
        if (! $contact) {
            return;
        }
        if (! $call->contact_id) {
            $call->update(['contact_id' => $contact->id]);
        }
        $x = $call->analysis['custom'] ?? [];
        $talked = collect($call->transcript ?? [])->where('role', 'user')->isNotEmpty();
        $status = in_array($x['lead_status'] ?? null, static::STATUSES) ? $x['lead_status'] : ($talked ? 'unclear' : 'no_answer');
        $u = ['last_called_at' => $call->ended_at ?? now()];
        if ($contact->status !== 'do_not_call' && ! (in_array($status, static::WEAK) && ! in_array($contact->status, static::WEAK))) {
            $u['status'] = $status;
        }
        if ($status === 'do_not_call') {
            $u['do_not_call'] = true;
        }
        foreach (['app_status' => 'app_status', 'main_need' => 'need', 'best_time' => 'best_time'] as $from => $to) {
            if (! empty($x[$from]) && is_string($x[$from])) {
                $u[$to] = mb_substr($x[$from], 0, 250);
            }
        }
        if (! $contact->first_name && ! empty($x['caller_name']) && is_string($x['caller_name'])) {
            $u += static::splitName($x['caller_name']);
        }
        $contact->update($u);
        if ($call->campaign_id) {
            CampaignContact::where('campaign_id', $call->campaign_id)->where('contact_id', $contact->id)->update(['outcome' => $status]);
        }
    }
}
