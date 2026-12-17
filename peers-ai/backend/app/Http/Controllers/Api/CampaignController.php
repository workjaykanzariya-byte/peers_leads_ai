<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Campaign;
use App\Models\CampaignContact;
use App\Models\Contact;
use App\Support\Ws;
use Illuminate\Http\Request;

/** Dialer: outbound calling campaigns. */
class CampaignController extends Controller
{
    public const DEFAULTS = ['window' => ['start' => '10:00', 'end' => '19:00', 'days' => [1, 2, 3, 4, 5, 6]], 'concurrency' => 1, 'retries' => 1, 'retry_gap_min' => 60, 'rules' => ['tags' => []], 'skip_dnc' => true];

    public function index()
    {
        return Campaign::where('workspace_id', Ws::id())->with('agent:id,name', 'phoneNumber:id,number,nickname')->withCount([
            'contacts', 'contacts as done_count' => fn ($q) => $q->where('status', 'done'), 'contacts as failed_count' => fn ($q) => $q->where('status', 'failed'),
        ])->orderByDesc('id')->get();
    }

    protected function rules(): array
    {
        return ['name' => 'sometimes|string|max:120', 'kind' => 'sometimes|in:standard,auto', 'agent_id' => 'nullable|integer', 'phone_number_id' => 'nullable|integer',
            'settings' => 'nullable|array', 'starts_at' => 'nullable|date', 'contact_ids' => 'nullable|array', 'contact_ids.*' => 'integer'];
    }

    public function store(Request $r)
    {
        $d = $r->validate($this->rules() + ['name' => 'required|string|max:120']);
        $c = Campaign::create(['workspace_id' => Ws::id(), 'name' => $d['name'], 'kind' => $d['kind'] ?? 'standard', 'agent_id' => $d['agent_id'] ?? null, 'phone_number_id' => $d['phone_number_id'] ?? null,
            'settings' => array_replace_recursive(self::DEFAULTS, $d['settings'] ?? []), 'starts_at' => $d['starts_at'] ?? null, 'status' => 'draft']);
        $this->attach($c, $d['contact_ids'] ?? []);

        return $this->show($c);
    }

    protected function attach(Campaign $c, array $ids): void
    {
        $valid = Contact::where('workspace_id', $c->workspace_id)->whereIn('id', $ids)->pluck('id');
        foreach ($valid as $id) {
            CampaignContact::firstOrCreate(['campaign_id' => $c->id, 'contact_id' => $id], ['status' => 'queued']);
        }
    }

    public function show(Campaign $campaign)
    {
        return $campaign->load('agent:id,name', 'phoneNumber:id,number,nickname')->loadCount('contacts')
            ->setAttribute('rows', $campaign->contacts()->with('contact:id,phone,first_name,last_name,do_not_call', 'contact.calls:id')->orderBy('id')->limit(1000)->get())
            ->setAttribute('stats', $campaign->contacts()->selectRaw('status, count(*) n')->groupBy('status')->pluck('n', 'status'));
    }

    public function update(Request $r, Campaign $campaign)
    {
        $d = $r->validate($this->rules());
        if (isset($d['settings'])) {
            $d['settings'] = array_replace_recursive(self::DEFAULTS, $campaign->settings ?? [], $d['settings']);
            if (isset($r->settings['rules']['tags'])) {
                $d['settings']['rules']['tags'] = $r->settings['rules']['tags'];
            }
            if (isset($r->settings['window']['days'])) {
                $d['settings']['window']['days'] = $r->settings['window']['days'];
            }
        }
        $campaign->update(collect($d)->except('contact_ids')->all());
        $this->attach($campaign, $d['contact_ids'] ?? []);

        return $this->show($campaign);
    }

    public function status(Request $r, Campaign $campaign)
    {
        $s = $r->validate(['status' => 'required|in:running,paused,completed,scheduled'])['status'];
        if (in_array($s, ['running', 'scheduled'])) {
            abort_if(! $campaign->agent_id || ! $campaign->phone_number_id, 422, 'Pick an agent and a phone number first.');
        }
        $campaign->update(['status' => $s]);

        return $this->show($campaign);
    }

    public function removeContact(Campaign $campaign, CampaignContact $row)
    {
        abort_if($row->campaign_id !== $campaign->id, 404);
        $row->delete();

        return $this->show($campaign);
    }

    public function destroy(Campaign $campaign)
    {
        $campaign->delete();

        return ['ok' => true];
    }
}
