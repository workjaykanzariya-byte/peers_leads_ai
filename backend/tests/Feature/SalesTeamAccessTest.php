<?php

namespace Tests\Feature;

use App\Models\Campaign;
use App\Models\CampaignLead;
use App\Models\Contact;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\User;
use App\Models\Workspace;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** A sales member sees and changes only the leads assigned to them; owners keep seeing everything. */
class SalesTeamAccessTest extends TestCase
{
    use RefreshDatabase;

    protected Workspace $ws;
    protected User $owner;
    protected User $ana;
    protected User $ben;

    protected function setUp(): void
    {
        parent::setUp();
        $this->ws = Workspace::create(['name' => 'Org']);
        $this->owner = User::create(['name' => 'Owner', 'email' => 'o@x.test', 'password' => 'secret123', 'role' => 'owner', 'active' => true]);
        $this->ana = User::create(['name' => 'Ana', 'email' => 'a@x.test', 'password' => 'secret123', 'role' => 'member', 'active' => true]);
        $this->ben = User::create(['name' => 'Ben', 'email' => 'b@x.test', 'password' => 'secret123', 'role' => 'member', 'active' => true]);
        $this->ana->workspaces()->sync([$this->ws->id]);
        $this->ben->workspaces()->sync([$this->ws->id]);
    }

    protected function lead(string $name, ?User $to = null): Contact
    {
        return Contact::create(['workspace_id' => $this->ws->id, 'first_name' => $name, 'linkedin_url' => "https://www.linkedin.com/in/$name/", 'assigned_to' => $to?->id]);
    }

    protected function chat(Contact $c): Conversation
    {
        $conv = Conversation::create(['workspace_id' => $this->ws->id, 'contact_id' => $c->id, 'channel' => 'linkedin', 'assigned_to' => $c->assigned_to, 'last_message_at' => now()]);
        Message::create(['conversation_id' => $conv->id, 'direction' => 'in', 'body' => 'Hi', 'status' => 'sent', 'sent_at' => now()]);

        return $conv;
    }

    public function test_member_sees_only_their_own_leads_and_chats(): void
    {
        $mine = $this->lead('mine', $this->ana);
        $other = $this->lead('other', $this->ben);
        $this->lead('nobody');
        $this->chat($mine);
        $this->chat($other);

        Sanctum::actingAs($this->ana);
        $this->getJson('/api/contacts')->assertOk()->assertJsonPath('total', 1)->assertJsonPath('data.0.id', $mine->id);
        $this->getJson('/api/contacts/list-counts')->assertOk()->assertJsonPath('all', 1);
        $this->getJson('/api/inbox')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson("/api/contacts/{$other->id}")->assertForbidden();

        Sanctum::actingAs($this->owner);
        $this->getJson('/api/contacts')->assertOk()->assertJsonPath('total', 3);
    }

    public function test_member_cannot_open_or_answer_someone_elses_chat(): void
    {
        $theirs = $this->chat($this->lead('other', $this->ben));
        Sanctum::actingAs($this->ana);
        $this->getJson("/api/conversations/{$theirs->id}")->assertForbidden();
        $this->postJson("/api/conversations/{$theirs->id}/reply", ['body' => 'hello'])->assertForbidden();
        $this->putJson("/api/contacts/{$theirs->contact_id}", ['notes' => 'x'])->assertForbidden();
    }

    public function test_member_is_kept_out_of_admin_areas(): void
    {
        Sanctum::actingAs($this->ana);
        foreach (['/api/linkedin-accounts', '/api/settings', '/api/users', '/api/team', '/api/contacts/export', '/api/integrations'] as $url) {
            $this->getJson($url)->assertForbidden();
        }
        $this->postJson('/api/campaigns', ['name' => 'x', 'type' => 'invitation'])->assertForbidden();
        $this->postJson('/api/team/assign', ['user_id' => $this->ana->id, 'contact_ids' => [1]])->assertForbidden();
        $this->postJson('/api/contacts/bulk', ['ids' => [1], 'action' => 'assign', 'user_id' => $this->ana->id])->assertForbidden();
    }

    public function test_member_cannot_take_leads_or_chats_for_themselves(): void
    {
        $mine = $this->lead('mine', $this->ana);
        $conv = $this->chat($mine);
        Sanctum::actingAs($this->ana);
        $this->putJson("/api/contacts/{$mine->id}", ['assigned_to' => $this->ben->id, 'blocked' => true, 'notes' => 'called'])->assertOk();
        $this->putJson("/api/conversations/{$conv->id}", ['assigned_to' => $this->ben->id])->assertOk();
        $mine->refresh();
        $this->assertSame($this->ana->id, $mine->assigned_to);
        $this->assertFalse($mine->blocked);
        $this->assertSame('called', $mine->notes);
        $this->assertSame($this->ana->id, $conv->fresh()->assigned_to);
    }

    public function test_assigning_a_campaign_also_hands_over_its_future_leads(): void
    {
        $camp = Campaign::create(['workspace_id' => $this->ws->id, 'name' => 'C', 'type' => 'invitation', 'status' => 'running']);
        $old = $this->lead('old');
        CampaignLead::create(['campaign_id' => $camp->id, 'contact_id' => $old->id]);
        $chat = $this->chat($old);

        Sanctum::actingAs($this->owner);
        $this->postJson('/api/team/assign', ['user_id' => $this->ana->id, 'campaign_id' => $camp->id, 'future' => true])->assertOk()->assertJsonPath('count', 1);
        $this->assertSame($this->ana->id, $old->fresh()->assigned_to);
        $this->assertSame($this->ana->id, $chat->fresh()->assigned_to);

        $new = $this->lead('new');
        CampaignLead::create(['campaign_id' => $camp->id, 'contact_id' => $new->id]);
        $this->assertSame($this->ana->id, $new->fresh()->assigned_to);

        $stats = $this->getJson('/api/team')->assertOk()->json('members');
        $this->assertSame(2, collect($stats)->firstWhere('id', $this->ana->id)['stats']['leads']);
    }

    public function test_admin_sets_password_which_is_stored_hashed(): void
    {
        Sanctum::actingAs($this->owner);
        $r = $this->postJson('/api/users', ['first_name' => 'Cara', 'email' => 'c@x.test', 'phone' => '+91 98765 43210', 'role' => 'member', 'password' => 'chosen-pass-1'])->assertOk();
        $this->assertNull($r->json('temporary_password'));
        $u = User::where('email', 'c@x.test')->first();
        $this->assertNotSame('chosen-pass-1', $u->getRawOriginal('password'));
        $this->assertTrue(Hash::check('chosen-pass-1', $u->password));
        $this->assertSame('+91 98765 43210', $u->phone);
    }

    public function test_extra_phone_numbers_are_saved_on_a_contact(): void
    {
        $mine = $this->lead('mine', $this->ana);
        Sanctum::actingAs($this->ana);
        $this->putJson("/api/contacts/{$mine->id}", ['extra_phones' => [['number' => ' +61 2 9000 0000 ', 'label' => 'Office'], ['number' => '']]])->assertOk();
        $this->assertSame([['number' => '+61 2 9000 0000', 'label' => 'Office']], $mine->fresh()->extra_phones);
    }
}
