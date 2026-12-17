<?php

namespace Tests\Feature;

use App\Http\Controllers\Api\ContactController;
use App\Models\Campaign;
use App\Models\CampaignLead;
use App\Models\Contact;
use App\Models\ContactList;
use App\Models\Workspace;
use App\Support\Ws;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Tests\TestCase;

/**
 * Guards the "Campaigns" lists in Contacts: every campaign's count must equal its own leads,
 * also when people are in more than one campaign, and campaigns must never move people
 * between the user's own lists.
 */
class CampaignListsTest extends TestCase
{
    use RefreshDatabase;

    public function test_each_campaign_list_matches_its_leads_even_with_overlap(): void
    {
        $ws = Workspace::create(['name' => 'Test']);
        Ws::force($ws->id);
        $mine = ContactList::create(['workspace_id' => $ws->id, 'name' => 'My list']);
        $people = collect(range(1, 10))->map(fn ($i) => Contact::create([
            'workspace_id' => $ws->id, 'first_name' => "P$i", 'last_name' => 'X',
            'linkedin_url' => "https://www.linkedin.com/in/p$i/", 'contact_list_id' => $i <= 3 ? $mine->id : null,
        ]));
        $a = Campaign::create(['workspace_id' => $ws->id, 'name' => 'A', 'type' => 'invitation', 'status' => 'paused']);
        $b = Campaign::create(['workspace_id' => $ws->id, 'name' => 'B', 'type' => 'invitation', 'status' => 'running']);
        foreach ($people->take(6) as $p) {
            CampaignLead::create(['campaign_id' => $a->id, 'contact_id' => $p->id]);
        }
        // B overlaps A by 2 people (skipped there, as the engine does), plus 4 of its own.
        foreach ($people->slice(4) as $p) {
            CampaignLead::create(['campaign_id' => $b->id, 'contact_id' => $p->id, 'status' => $p->id <= $people[5]->id ? 'skipped' : 'queued']);
        }

        $counts = collect(ContactController::campaignCounts($ws->id))->keyBy('id');
        $ctl = app(ContactController::class);
        foreach ([$a, $b] as $c) {
            $this->assertSame($c->leads()->count(), $counts[$c->id]['n'], "Campaign {$c->name} count");
            $shown = $ctl->index(new Request(['campaign_id' => $c->id, 'per_page' => 100]));
            $this->assertSame($c->leads()->count(), $shown->total(), "Campaign {$c->name} list");
        }
        $this->assertSame(6, $counts[$a->id]['n']);
        $this->assertSame(6, $counts[$b->id]['n']);
        // The user's own list is untouched.
        $this->assertSame(3, Contact::where('contact_list_id', $mine->id)->count());
    }

    public function test_archived_campaigns_are_not_listed(): void
    {
        $ws = Workspace::create(['name' => 'Test']);
        Campaign::create(['workspace_id' => $ws->id, 'name' => 'Old', 'type' => 'invitation', 'status' => 'archived']);
        $this->assertSame([], ContactController::campaignCounts($ws->id));
    }
}
