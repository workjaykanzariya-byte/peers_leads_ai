<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Contact;
use App\Models\ContactList;
use App\Services\Leads;
use App\Support\Ws;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Lists: named groups of leads that a campaign can call. */
class ListController extends Controller
{
    protected function mine(ContactList $list): ContactList
    {
        abort_if($list->workspace_id !== Ws::id(), 404);

        return $list;
    }

    public function index()
    {
        $lists = ContactList::where('workspace_id', Ws::id())->withCount('contacts')->orderByDesc('id')->get();
        $by = DB::table('ai_list_contacts as l')->join('ai_contacts as c', 'c.id', '=', 'l.contact_id')->whereIn('l.list_id', $lists->pluck('id'))
            ->selectRaw('l.list_id, c.status, count(*) n')->groupBy('l.list_id', 'c.status')->get()->groupBy('list_id');

        return $lists->map(fn ($l) => $l->setAttribute('statuses', ($by[$l->id] ?? collect())->pluck('n', 'status')));
    }

    public function store(Request $r)
    {
        $d = $r->validate(['name' => 'required|string|max:120', 'description' => 'nullable|string|max:2000', 'numbers' => 'nullable|string|max:200000', 'contact_ids' => 'nullable|array', 'contact_ids.*' => 'integer']);
        $list = ContactList::create(['workspace_id' => Ws::id(), 'name' => $d['name'], 'description' => $d['description'] ?? null]);
        $this->fill($list, $d);

        return $list->loadCount('contacts');
    }

    public function show(ContactList $list)
    {
        return $this->mine($list)->loadCount('contacts');
    }

    public function update(Request $r, ContactList $list)
    {
        $this->mine($list)->update($r->validate(['name' => 'sometimes|string|max:120', 'description' => 'nullable|string|max:2000']));

        return $list->loadCount('contacts');
    }

    /** Deletes the list only. The people in it stay in Leads. */
    public function destroy(ContactList $list)
    {
        $this->mine($list)->delete();

        return ['ok' => true];
    }

    /** Add people: chosen leads, pasted numbers, or a CSV file. */
    public function add(Request $r, ContactList $list)
    {
        $this->mine($list);
        $d = $r->validate(['numbers' => 'nullable|string|max:200000', 'contact_ids' => 'nullable|array', 'contact_ids.*' => 'integer', 'file' => 'nullable|file|max:10240']);
        $before = $list->contacts()->count();
        if ($r->hasFile('file')) {
            $d['contact_ids'] = array_merge($d['contact_ids'] ?? [], app(ContactController::class)->import($r)['ids']);
        }
        $this->fill($list, $d);

        return ['added' => $list->contacts()->count() - $before, 'list' => $list->loadCount('contacts')];
    }

    public function remove(Request $r, ContactList $list)
    {
        $ids = $r->validate(['contact_ids' => 'required|array', 'contact_ids.*' => 'integer'])['contact_ids'];
        $this->mine($list)->contacts()->detach($ids);

        return ['ok' => true];
    }

    protected function fill(ContactList $list, array $d): void
    {
        $ids = Contact::where('workspace_id', $list->workspace_id)->whereIn('id', $d['contact_ids'] ?? [])->pluck('id')->all();
        foreach (Leads::parseLines($d['numbers'] ?? '') as $p) {
            $ids[] = Leads::findOrMake($list->workspace_id, $p['phone'], $p['name'] ?: null)->id;
        }
        $list->contacts()->syncWithoutDetaching(array_unique($ids));
    }
}
