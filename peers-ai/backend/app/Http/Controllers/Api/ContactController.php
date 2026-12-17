<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Contact;
use App\Support\Ws;
use Illuminate\Http\Request;

class ContactController extends Controller
{
    public function index(Request $r)
    {
        $q = Contact::where('workspace_id', Ws::id())->withCount('calls')->withMax('calls', 'created_at');
        if ($r->filled('search')) {
            $s = "%{$r->search}%";
            $q->where(fn ($w) => $w->where('phone', 'ilike', $s)->orWhere('first_name', 'ilike', $s)->orWhere('last_name', 'ilike', $s)->orWhere('email', 'ilike', $s));
        }
        if ($r->filled('tag')) {
            $q->whereJsonContains('tags', $r->tag);
        }
        if ($r->filled('dnc')) {
            $q->where('do_not_call', $r->boolean('dnc'));
        }

        return $q->orderByDesc('id')->paginate(min(200, $r->integer('per_page', 50)));
    }

    protected function rules(): array
    {
        return ['phone' => 'nullable|string|max:20', 'first_name' => 'nullable|string|max:80', 'last_name' => 'nullable|string|max:80', 'email' => 'nullable|email|max:160',
            'tags' => 'nullable|array', 'fields' => 'nullable|array', 'do_not_call' => 'nullable|boolean', 'memory' => 'nullable|string|max:4000', 'external_id' => 'nullable|string|max:120'];
    }

    public function store(Request $r)
    {
        $d = $r->validate($this->rules());
        if (! empty($d['phone'])) {
            $d['phone'] = PhoneController::e164($d['phone']);
        }

        return Contact::create($d + ['workspace_id' => Ws::id()]);
    }

    public function show(Contact $contact)
    {
        return $contact->load(['calls' => fn ($q) => $q->select('id', 'uid', 'contact_id', 'agent_id', 'channel', 'status', 'created_at', 'duration_ms', 'analysis')->orderByDesc('id')->limit(50)]);
    }

    public function update(Request $r, Contact $contact)
    {
        $d = $r->validate($this->rules());
        if (! empty($d['phone'])) {
            $d['phone'] = PhoneController::e164($d['phone']);
        }
        $contact->update($d);

        return $contact;
    }

    public function destroy(Contact $contact)
    {
        $contact->delete();

        return ['ok' => true];
    }

    /** CSV with columns like phone, first_name, last_name, email, tags; other columns become fields. */
    public function import(Request $r)
    {
        $r->validate(['file' => 'required|file|max:10240']);
        $rows = array_map('str_getcsv', file($r->file('file')->getRealPath(), FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES));
        $head = array_map(fn ($h) => preg_replace('/\W+/', '_', strtolower(trim($h, "\xEF\xBB\xBF \t"))), array_shift($rows) ?: []);
        $ws = Ws::id();
        $n = 0;
        $ids = [];
        foreach ($rows as $row) {
            $rec = array_combine($head, array_pad(array_slice($row, 0, count($head)), count($head), ''));
            $phone = $rec['phone'] ?? $rec['phone_number'] ?? $rec['mobile'] ?? $rec['number'] ?? '';
            if (! trim($phone)) {
                continue;
            }
            $phone = PhoneController::e164($phone);
            $known = ['phone', 'phone_number', 'mobile', 'number', 'first_name', 'last_name', 'name', 'email', 'tags'];
            $first = $rec['first_name'] ?? (isset($rec['name']) ? strtok($rec['name'], ' ') : null);
            $c = Contact::updateOrCreate(['workspace_id' => $ws, 'phone' => $phone], array_filter([
                'first_name' => $first, 'last_name' => $rec['last_name'] ?? (isset($rec['name']) ? trim(substr($rec['name'], strlen((string) $first))) : null),
                'email' => $rec['email'] ?? null,
                'tags' => ! empty($rec['tags']) ? array_map('trim', explode(';', str_replace(',', ';', $rec['tags']))) : null,
                'fields' => array_filter(array_diff_key($rec, array_flip($known)), fn ($v) => $v !== '') ?: null,
            ], fn ($v) => $v !== null && $v !== ''));
            $ids[] = $c->id;
            $n++;
        }

        return ['imported' => $n, 'ids' => $ids];
    }

    public function export()
    {
        $rows = Contact::where('workspace_id', Ws::id())->orderBy('id')->get();
        $out = "phone,first_name,last_name,email,tags,do_not_call,external_id\n";
        foreach ($rows as $c) {
            $out .= implode(',', array_map(fn ($v) => '"'.str_replace('"', '""', (string) $v).'"', [$c->phone, $c->first_name, $c->last_name, $c->email, implode(';', $c->tags ?? []), $c->do_not_call ? 'yes' : 'no', $c->external_id]))."\n";
        }

        return response($out, 200, ['Content-Type' => 'text/csv', 'Content-Disposition' => 'attachment; filename="peers-ai-contacts.csv"']);
    }
}
