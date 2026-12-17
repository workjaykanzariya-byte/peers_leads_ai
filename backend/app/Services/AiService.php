<?php

namespace App\Services;

use App\Models\AppSetting;
use App\Models\Contact;
use App\Models\KnowledgeBase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

/**
 * Local AI through Ollama (no credits, nothing leaves this PC).
 * Every method has a rule-based fallback so the app keeps working when Ollama is off.
 */
class AiService
{
    public const CATEGORIES = ['interested', 'conversation', 'question', 'objection', 'not_interested', 'out_of_office', 'needs_answer'];

    public static function config(): array
    {
        return array_merge([
            'enabled' => true,
            'url' => 'http://127.0.0.1:11434',
            'model' => 'llama3.2',
        ], AppSetting::get('ai.config', []) ?? []);
    }

    public static function chat(string $system, string $user, float $temperature = 0.6, int $timeout = 60): ?string
    {
        $cfg = static::config();
        if (! $cfg['enabled']) {
            return null;
        }
        try {
            $res = Http::timeout($timeout)->post(rtrim($cfg['url'], '/').'/api/chat', [
                'model' => $cfg['model'],
                'stream' => false,
                'think' => false,
                'options' => ['temperature' => $temperature, 'num_ctx' => 4096],
                'messages' => [
                    ['role' => 'system', 'content' => $system],
                    ['role' => 'user', 'content' => $user],
                ],
            ]);
            if (! $res->ok()) {
                return null;
            }
            $text = trim((string) data_get($res->json(), 'message.content'));
            $text = preg_replace('/<think>.*?<\/think>/s', '', $text);

            return trim($text) ?: null;
        } catch (\Throwable $e) {
            return null;
        }
    }

    public static function status(): array
    {
        $cfg = static::config();
        try {
            $res = Http::timeout(3)->get(rtrim($cfg['url'], '/').'/api/tags');
            $models = collect($res->json('models') ?? [])->pluck('name')->values();

            return ['online' => $res->ok(), 'models' => $models, 'model' => $cfg['model'], 'enabled' => $cfg['enabled']];
        } catch (\Throwable $e) {
            return ['online' => false, 'models' => [], 'model' => $cfg['model'], 'enabled' => $cfg['enabled']];
        }
    }

    protected static function kbSummary(?KnowledgeBase $kb): string
    {
        if (! $kb) {
            return 'Company: '.AppSetting::get('company.name', 'Peers Global');
        }
        $faqs = collect($kb->faqs ?? [])->map(fn ($f) => 'Q: '.($f['q'] ?? '').' A: '.($f['a'] ?? ''))->implode("\n");
        $obj = collect($kb->objections ?? [])->map(fn ($f) => 'If they say: '.($f['q'] ?? '').' → answer: '.($f['a'] ?? ''))->implode("\n");
        $style = $kb->writing_style ?? [];
        $goal = $kb->goal === 'custom' ? $kb->goal_custom : str_replace('_', ' ', $kb->goal);

        return trim("Company: {$kb->company_name}
Who we help: {$kb->who_you_help}
What we sell: {$kb->what_you_sell}
Value proposition: {$kb->value_proposition}
Goal of every reply: {$goal}. Done when: {$kb->done_when}
Booking link: {$kb->booking_link}
When interested: {$kb->interested_action}
Proof points: {$kb->proof_points}
Never say: {$kb->never_say}
FAQs:
{$faqs}
Objections:
{$obj}
Writing style: tone ".($style['tone'] ?? 'friendly').', length '.($style['length'] ?? 'short').', personalisation '.($style['personalisation'] ?? 'medium').'. Open: '.($style['open'] ?? '').'. End: '.($style['end'] ?? '').'. Use words: '.($style['use_words'] ?? '').'. Avoid words: '.($style['avoid_words'] ?? '').'. Do: '.($style['do'] ?? '').". Don't: ".($style['dont'] ?? ''));
    }

    /** Classify an inbound reply into one of the QuickLead-style categories. Clear cases use rules, the rest go to the AI. */
    public static function classify(string $text): string
    {
        $rule = static::classifyRules($text);
        if (! in_array($rule, ['conversation', 'question'])) {
            return $rule;
        }
        $out = static::chat(
            "You label replies to LinkedIn sales outreach. Answer with exactly one label from: ".implode(', ', static::CATEGORIES).".\n".
            "Examples:\n\"Sure, when works for you?\" -> interested\n\"Tell me more\" -> interested\n\"How much does it cost?\" -> question\n\"We already use another tool\" -> objection\n\"Not now, maybe next year\" -> objection\n\"No thanks\" -> not_interested\n\"I am on vacation until Monday\" -> out_of_office\n\"Can you share your GST number and legal entity?\" -> needs_answer\n\"Thanks for connecting, nice to meet you\" -> conversation",
            "Reply: \"$text\"\nLabel:",
            0.0,
            30
        );
        if ($out) {
            // Take the first label the model wrote. Longer labels first, so "not_interested" never reads as "interested".
            $w = str_replace(' ', '_', trim(strtolower(preg_replace('/[^a-z_ ]/i', ' ', $out))));
            $labels = static::CATEGORIES;
            usort($labels, fn ($a, $b) => strlen($b) - strlen($a));
            $best = null;
            foreach ($labels as $c) {
                $pos = strpos($w, $c);
                if ($pos !== false && ($best === null || $pos < $best[1])) {
                    $best = [$c, $pos];
                }
            }
            $label = $best[0] ?? null;
            // "Away" needs words that say so; a plain "Hello" or "Great" is never out of office.
            if ($label === 'out_of_office' && ! static::looksAway($text)) {
                $label = null;
            }
            if ($label) {
                return $label;
            }
        }

        return $rule;
    }

    /** Words that really mean "I'm away" (whole words only: "Good" or "Book" must not match "ooo"). */
    public static function looksAway(string $text): bool
    {
        return (bool) preg_match('/\b(out of (the )?office|on leave|on vacation|vacation|on holiday|holidays?|away until|back on|back in the office|currently away|annual leave|maternity leave|paternity leave|ooo|auto[- ]?reply)\b/i', $text);
    }

    public static function classifyRules(string $text): string
    {
        $t = strtolower($text);
        $has = fn (array $words) => collect($words)->contains(fn ($w) => str_contains($t, $w));
        if (static::looksAway($text)) {
            return 'out_of_office';
        }
        if ($has(['not interested', 'no thanks', 'no, thanks', 'unsubscribe', 'stop messaging', 'remove me', 'not for us'])) {
            return 'not_interested';
        }
        if ($has(['already use', 'already have', 'no budget', 'not now', 'maybe later', 'too expensive', 'next quarter', 'busy right now'])) {
            return 'objection';
        }
        if ($has(['sure', 'interested', "let's talk", 'lets talk', 'happy to', 'sounds good', 'when works', 'book', 'call', 'tell me more', 'send details', 'yes'])) {
            return 'interested';
        }
        if (str_contains($t, '?') || $has(['how much', 'price', 'cost', 'how does', 'what is'])) {
            return 'question';
        }

        return 'conversation';
    }

    /** Draft a reply to the conversation from the knowledge base. */
    public static function draftReply(?KnowledgeBase $kb, Contact $contact, array $history, string $category): ?string
    {
        if ($category === 'out_of_office') {
            return null;
        }
        $behaviour = [
            'interested' => 'Reach the goal now (for example share the booking link). Keep it short.',
            'conversation' => 'Reply to what they said and keep the conversation going. Do not push for a call unless they ask.',
            'question' => 'Answer their question from the FAQs, then at most a light next step.',
            'objection' => 'Answer with the matching objection reply. For "not now" write one friendly line, no push.',
            'not_interested' => 'Polite one-line close. No pitch.',
            'needs_answer' => 'Say you will check and come back shortly. Do not guess.',
        ][$category] ?? 'Reply helpfully.';

        $conv = collect($history)->map(fn ($m) => ($m['direction'] === 'in' ? $contact->first_name : 'Me').': '.$m['body'])->implode("\n");
        $out = static::chat(
            "You write LinkedIn replies on behalf of the sender. Plain text only, no subject line, no placeholders, no emojis, under 70 words. Never invent facts.\n".static::kbSummary($kb),
            "Lead: {$contact->full_name}, {$contact->job_title} at {$contact->company}.\nConversation so far:\n$conv\n\nReply category: $category. What to do: $behaviour\nWrite only the reply text:",
            0.5
        );
        if ($out) {
            return trim($out, " \"\n");
        }
        $first = $contact->first_name ?: 'there';
        $link = $kb?->booking_link ? ' Here is my calendar: '.$kb->booking_link : ' What day works for a quick 15-minute call?';

        return match ($category) {
            'interested' => "Great to hear, $first!$link",
            'question' => "Good question, $first. Happy to explain properly on a short call, or I can send a quick overview here. Which do you prefer?",
            'objection' => "Totally understand, $first. No pressure at all. Mind if I check back in a few months?",
            'not_interested' => "Thanks for letting me know, $first. All the best!",
            'needs_answer' => "Thanks $first, let me check that and get back to you shortly.",
            default => "Thanks for the reply, $first! How are things going at ".($contact->company ?: 'your end').'?',
        };
    }

    /** Write a personalised outreach message (AI message step). */
    public static function writeMessage(?KnowledgeBase $kb, Contact $contact, string $kind, ?string $instructions = null): string
    {
        $limit = $kind === 'invite' ? 'under 280 characters (LinkedIn invitation note limit is 300)' : 'under 90 words';
        $out = static::chat(
            "You write personalised LinkedIn outreach. Plain text, $limit, no emojis, no placeholders, sound human.\n".static::kbSummary($kb),
            "Write a $kind message to {$contact->full_name}, headline: {$contact->headline}, title: {$contact->job_title}, company: {$contact->company}, location: {$contact->location}.".($instructions ? " Extra instructions: $instructions" : '').' Only the message text:',
            0.7
        );
        if ($out) {
            $out = trim($out, " \"\n");

            return $kind === 'invite' ? Str::limit($out, 295, '') : $out;
        }
        $first = $contact->first_name ?: 'there';

        return $kind === 'invite'
            ? "Hi $first, I came across your profile and would love to connect with fellow business leaders".($contact->industry ? " in {$contact->industry}" : '').'.'
            : "Hi $first, thanks for connecting! I work with business owners like you at ".($kb?->company_name ?: AppSetting::get('company.name', 'Peers Global')).'. Would you be open to a short chat?';
    }

    /** Read a website and pre-fill the knowledge base fields. */
    public static function readWebsite(string $url): array
    {
        try {
            $html = Http::timeout(15)->withHeaders(['User-Agent' => 'Mozilla/5.0 PeersLeads'])->get($url)->body();
        } catch (\Throwable $e) {
            return ['error' => 'Could not open the website.'];
        }
        $title = preg_match('/<title[^>]*>(.*?)<\/title>/si', $html, $m) ? html_entity_decode(trim($m[1])) : '';
        $desc = preg_match('/<meta[^>]+name=["\']description["\'][^>]+content=["\']([^"\']+)/i', $html, $m) ? html_entity_decode($m[1]) : '';
        $text = trim(preg_replace('/\s+/', ' ', strip_tags(preg_replace('/<(script|style|noscript)[^>]*>.*?<\/\1>/si', ' ', $html))));
        $text = Str::limit($text, 6000, '');

        $json = static::chat(
            'Extract company info from website text. Reply with JSON only: {"company_name":"","who_you_help":"","what_you_sell":"","value_proposition":"","faqs":[{"q":"","a":""}],"proof_points":""}',
            "Title: $title\nDescription: $desc\nText: $text",
            0.2,
            120
        );
        if ($json && preg_match('/\{.*\}/s', $json, $m)) {
            $data = json_decode($m[0], true);
            if (is_array($data)) {
                return $data;
            }
        }

        return [
            'company_name' => trim(explode('|', explode(' - ', $title)[0])[0]),
            'what_you_sell' => $desc,
            'value_proposition' => Str::limit($desc ?: $text, 300),
        ];
    }
}
