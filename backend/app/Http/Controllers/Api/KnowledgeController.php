<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Contact;
use App\Models\ContactList;
use App\Models\KnowledgeBase;
use App\Models\LinkedinAccount;
use App\Models\Message;
use App\Models\SignalEngagement;
use App\Models\SignalPost;
use App\Models\SocialSignal;
use App\Models\Template;
use App\Services\AiService;
use App\Services\Drivers\DemoProfiles;
use App\Services\Drivers\Drivers;
use App\Services\IcpScorer;
use App\Support\Ws;
use Illuminate\Http\Request;

/** Knowledge bases, message templates and social signals. */
class KnowledgeController extends Controller
{
    /* ---------- Knowledge base ---------- */

    public function kbIndex()
    {
        return KnowledgeBase::where('workspace_id', Ws::id())->orderBy('id')->get()->map(fn ($k) => $k->toArray() + [
            'profiles' => LinkedinAccount::where('knowledge_base_id', $k->id)->get(['id', 'name']),
        ]);
    }

    public function kbShow(KnowledgeBase $kb)
    {
        return $kb;
    }

    protected function kbData(Request $r): array
    {
        return $r->validate([
            'name' => 'sometimes|string|max:120', 'website' => 'nullable|string', 'company_name' => 'nullable|string',
            'who_you_help' => 'nullable|string', 'what_you_sell' => 'nullable|string', 'value_proposition' => 'nullable|string',
            'faqs' => 'sometimes|array', 'objections' => 'sometimes|array', 'goal' => 'sometimes|string', 'goal_custom' => 'nullable|string',
            'done_when' => 'nullable|string', 'booking_link' => 'nullable|string', 'interested_action' => 'sometimes|string',
            'proof_points' => 'nullable|string', 'never_say' => 'nullable|string', 'writing_style' => 'sometimes|array',
            'reply_assistant_enabled' => 'sometimes|boolean', 'reply_scope' => 'sometimes|in:campaign,all', 'send_to_slack' => 'sometimes|boolean',
        ]);
    }

    public function kbStore(Request $r)
    {
        $data = $this->kbData($r);

        return KnowledgeBase::create($data + ['workspace_id' => Ws::id(), 'name' => $data['name'] ?? 'New knowledge base']);
    }

    public function kbUpdate(Request $r, KnowledgeBase $kb)
    {
        $kb->update($this->kbData($r));

        return $kb;
    }

    public function kbDestroy(KnowledgeBase $kb)
    {
        $kb->delete();

        return ['ok' => true];
    }

    public function readWebsite(Request $r)
    {
        $url = $r->validate(['url' => 'required|string'])['url'];
        if (! str_starts_with($url, 'http')) {
            $url = 'https://'.$url;
        }

        return AiService::readWebsite($url);
    }

    /** Learn writing style from the last 50 messages this account sent. */
    public function learnStyle(Request $r)
    {
        $accountId = $r->integer('account_id');
        $msgs = Message::where('direction', 'out')->where('status', 'sent')
            ->whereHas('conversation', fn ($q) => $q->where('workspace_id', Ws::id())->when($accountId, fn ($w) => $w->where('linkedin_account_id', $accountId)))
            ->latest()->limit(50)->pluck('body');
        if ($msgs->count() < 3) {
            return ['error' => 'Need at least 3 sent messages to learn from. Send a few messages first.'];
        }
        $avg = $msgs->avg(fn ($m) => str_word_count($m));
        $json = AiService::chat(
            'Analyse the writing style of these LinkedIn messages. Reply with JSON only: {"tone":"friendly|professional|formal","length":"short|medium|long","personalisation":"light|medium|deep","open":"","end":"","use_words":"","avoid_words":"","do":"","dont":""}',
            $msgs->implode("\n---\n"),
            0.2,
            90
        );
        if ($json && preg_match('/\{.*\}/s', $json, $m) && ($d = json_decode($m[0], true))) {
            return $d;
        }

        return ['tone' => 'friendly', 'length' => $avg < 40 ? 'short' : ($avg < 90 ? 'medium' : 'long'), 'personalisation' => 'medium'];
    }

    /** Sandbox: what would the AI answer to this lead message? */
    public function testReply(Request $r)
    {
        $data = $r->validate(['kb' => 'required|array', 'history' => 'required|array', 'lead' => 'nullable|array']);
        $kb = new KnowledgeBase($data['kb']);
        $lead = $data['lead'] ?? [];
        $contact = new Contact([
            'first_name' => $lead['first_name'] ?? 'Alex', 'last_name' => $lead['last_name'] ?? 'Morgan',
            'job_title' => $lead['job_title'] ?? 'Head of Sales', 'company' => $lead['company'] ?? 'Northwind Logistics',
        ]);
        $last = collect($data['history'])->where('direction', 'in')->last();
        $category = $last ? AiService::classify($last['body']) : 'conversation';
        $reply = AiService::draftReply($kb, $contact, $data['history'], $category);

        return ['category' => $category, 'reply' => $reply ?? '(No reply for out-of-office messages: a reminder is created instead.)'];
    }

    /* ---------- Templates ---------- */

    public function templates(Request $r)
    {
        return Template::where(fn ($q) => $q->where('workspace_id', Ws::id())->orWhere('is_library', true))
            ->when($r->filled('type'), fn ($q) => $q->where('type', $r->input('type')))
            ->when($r->filled('search'), fn ($q) => $q->whereRaw('lower(name) like ?', ['%'.strtolower($r->input('search')).'%']))
            ->orderBy('is_library')->orderBy('name')->get();
    }

    public function storeTemplate(Request $r)
    {
        $data = $r->validate(['type' => 'required|in:invitation,message,inmail,email,sequence', 'name' => 'required|string|max:120', 'subject' => 'nullable|string', 'body' => 'nullable|string', 'sequence' => 'nullable|array']);
        if ($data['type'] === 'invitation' && isset($data['body'])) {
            abort_if(mb_strlen($data['body']) > 300, 422, 'Invitation notes are limited to 300 characters by LinkedIn.');
        }

        return Template::create($data + ['workspace_id' => Ws::id()]);
    }

    public function updateTemplate(Request $r, Template $template)
    {
        abort_if($template->is_library, 403, 'Library templates are read-only. Use one as a starting point instead.');
        $template->update($r->validate(['name' => 'sometimes|string|max:120', 'subject' => 'nullable|string', 'body' => 'nullable|string', 'sequence' => 'nullable|array']));

        return $template;
    }

    public function destroyTemplate(Template $template)
    {
        abort_if($template->is_library, 403, 'Library templates cannot be deleted.');
        $template->delete();

        return ['ok' => true];
    }

    /* ---------- Social signals ---------- */

    public function signals()
    {
        $ws = Ws::id();
        $signals = SocialSignal::where('workspace_id', $ws)->withCount('posts')->latest()->get();
        $postIds = SignalPost::whereIn('social_signal_id', $signals->pluck('id'))->pluck('id');
        $eng = SignalEngagement::whereIn('signal_post_id', $postIds)->selectRaw('type, count(distinct contact_id) n')->groupBy('type')->pluck('n', 'type');

        return [
            'signals' => $signals,
            'stats' => [
                'contacts' => SignalEngagement::whereIn('signal_post_id', $postIds)->distinct('contact_id')->count('contact_id'),
                'creators' => (int) ($eng['creator'] ?? 0),
                'likers' => (int) ($eng['liker'] ?? 0),
                'commenters' => (int) ($eng['commenter'] ?? 0),
            ],
        ];
    }

    public function posts(Request $r)
    {
        $ids = SocialSignal::where('workspace_id', Ws::id())->pluck('id');

        return SignalPost::whereIn('social_signal_id', $r->filled('signal_id') ? [$r->integer('signal_id')] : $ids)
            ->with(['signal:id,name,query', 'engagements.contact:id,first_name,last_name,headline,icp_score'])
            ->withCount('engagements')->latest('posted_at')->paginate(20);
    }

    public function storeSignal(Request $r)
    {
        $data = $r->validate([
            'name' => 'required|string|max:120', 'type' => 'required|in:keyword,hashtag,profile,post', 'query' => 'required|string|max:300',
            'capture' => 'nullable|array', 'linkedin_account_id' => 'nullable|integer',
        ]);
        $list = ContactList::create(['workspace_id' => Ws::id(), 'name' => 'Signal: '.$data['name'], 'source' => 'social_signal']);
        $s = SocialSignal::create($data + ['workspace_id' => Ws::id(), 'contact_list_id' => $list->id, 'capture' => $data['capture'] ?? ['creators', 'likers', 'commenters']]);
        $this->runSignal($s);

        return $s->loadCount('posts');
    }

    public function updateSignal(Request $r, SocialSignal $signal)
    {
        $signal->update($r->validate(['name' => 'sometimes|string', 'active' => 'sometimes|boolean', 'capture' => 'sometimes|array']));

        return $signal;
    }

    public function destroySignal(SocialSignal $signal)
    {
        $signal->delete();

        return ['ok' => true];
    }

    public function run(SocialSignal $signal)
    {
        return ['captured' => $this->runSignal($signal)];
    }

    /** Find posts for the signal and capture the people engaging with them. */
    protected function runSignal(SocialSignal $s): int
    {
        $account = LinkedinAccount::find($s->linkedin_account_id) ?? LinkedinAccount::where('workspace_id', $s->workspace_id)->first();
        $live = $account && $account->driver === 'browser' && Drivers::liveMode();
        $posts = $live ? [] : $this->demoPosts($s); // live post search runs through the browser driver (search command)
        $icp = IcpScorer::profile();
        $captured = 0;
        foreach ($posts as $p) {
            $author = Contact::create($p['author'] + ['workspace_id' => $s->workspace_id, 'contact_list_id' => $s->contact_list_id, 'source' => 'social_signal', 'tags' => ['signal:'.$s->name]]);
            IcpScorer::apply($author, $icp);
            $post = SignalPost::create([
                'social_signal_id' => $s->id, 'author_contact_id' => $author->id, 'author_name' => $author->full_name, 'author_headline' => $author->headline,
                'content' => $p['content'], 'post_url' => $p['url'], 'likes' => $p['likes'], 'comments' => $p['comments'], 'intent' => $p['intent'], 'posted_at' => $p['posted_at'],
            ]);
            if (in_array('creators', $s->capture ?? [])) {
                SignalEngagement::create(['signal_post_id' => $post->id, 'contact_id' => $author->id, 'type' => 'creator']);
                $captured++;
            }
            foreach ($p['engagers'] as $e) {
                $type = $e['type'];
                if (! in_array($type.'s', $s->capture ?? [])) {
                    continue;
                }
                $c = Contact::create($e['profile'] + ['workspace_id' => $s->workspace_id, 'contact_list_id' => $s->contact_list_id, 'source' => 'social_signal', 'tags' => ['signal:'.$s->name]]);
                IcpScorer::apply($c, $icp);
                SignalEngagement::create(['signal_post_id' => $post->id, 'contact_id' => $c->id, 'type' => $type, 'comment' => $e['comment'] ?? null]);
                $captured++;
            }
        }
        $s->update(['last_run_at' => now()]);

        return $captured;
    }

    protected function demoPosts(SocialSignal $s): array
    {
        $topic = ltrim($s->query, '#');
        $lines = [
            ['Looking for a strong business network to grow in 2027. Any recommendations around %s?', 'Looking for solutions'],
            ['We just closed our biggest quarter. Lessons learned about %s in this thread.', 'Sharing success'],
            ['Hiring is hard. How are other founders handling %s this year?', 'Asking peers'],
            ['Hot take: most %s advice ignores small business owners.', 'Opinion'],
        ];
        $out = [];
        foreach (array_slice($lines, 0, random_int(2, 4)) as [$tpl, $intent]) {
            $authorP = DemoProfiles::make(1, $topic)[0];
            unset($authorP['custom_fields']);
            $engagers = [];
            foreach (DemoProfiles::make(random_int(2, 5), $topic.'e') as $i => $p) {
                unset($p['custom_fields']);
                $type = $i % 3 === 0 ? 'commenter' : 'liker';
                $engagers[] = ['type' => $type, 'profile' => $p + ['custom_fields' => ['demo' => true]], 'comment' => $type === 'commenter' ? 'Great point, we see the same.' : null];
            }
            $out[] = [
                'author' => $authorP + ['custom_fields' => ['demo' => true]],
                'content' => sprintf($tpl, $topic),
                'url' => 'https://www.linkedin.com/feed/update/urn:li:activity:demo-'.substr(md5(uniqid()), 0, 10),
                'likes' => random_int(5, 400), 'comments' => random_int(1, 60), 'intent' => $intent,
                'posted_at' => now()->subHours(random_int(1, 96)),
                'engagers' => $engagers,
            ];
        }

        return $out;
    }
}
