<?php

namespace App\Services;

use App\Models\Agent;
use App\Models\Call;
use Illuminate\Support\Facades\Http;

/** Runs one agent turn: builds the instructions, adds knowledge, asks the model and handles functions. */
class Brain
{
    public const BUILDER_MODEL = ['provider' => 'ollama', 'model' => 'qwen3:4b', 'temperature' => 0.2, 'timeout' => 240];

    public static function fill(?string $text, array $vars): string
    {
        return preg_replace_callback('/\{\{\s*([\w.]+)\s*\}\}/', fn ($m) => (string) ($vars[$m[1]] ?? ''), (string) $text);
    }

    public static function vars(Agent $agent, Call $call): array
    {
        $now = now($agent->timezone ?: 'Asia/Kolkata');
        $contact = $call->contact;
        $name = trim((string) ($call->variables['name'] ?? '')); // the name typed next to a number in a Phone Link list

        return array_merge(
            ['agent_name' => $agent->voice['persona'] ?? $agent->name],
            $name !== '' ? ['first_name' => strtok($name, ' ')] : [],
            $agent->settings['security']['default_variables'] ?? [],
            ['current_time' => $now->format('l, j F Y, g:i A'), 'company' => \App\Support\Conf::get('company.name', 'our company', $agent->workspace_id)],
            $contact ? array_filter(['first_name' => $contact->first_name, 'last_name' => $contact->last_name, 'phone' => $contact->phone, 'email' => $contact->email]) : [],
            $call->variables ?? [],
        );
    }

    public static function welcome(Agent $agent, Call $call): ?string
    {
        if ($agent->welcome_mode === 'user_first') {
            return null;
        }
        if ($agent->welcome_mode === 'ai_dynamic' || ! trim((string) $agent->welcome_message)) {
            $r = Llm::chat([
                ['role' => 'system', 'content' => static::system($agent, $call, [])],
                ['role' => 'user', 'content' => '(The call has just connected. Say your opening line now, one short sentence.)'],
            ], static::llm($agent), $agent->workspace_id);

            return static::clean($r['text']) ?: 'Hello, how can I help you today?';
        }

        // Settings: start the call in Hindi or Gujarati with the opening line written for that language.
        $start = static::startLanguage($agent);
        $text = $start ? trim((string) ($agent->settings['welcome_by_language'][$start] ?? '')) : '';

        return preg_replace('/\s+([,.!?।])/u', '$1', static::fill($text ?: $agent->welcome_message, static::vars($agent, $call))); // "Hi , this is" when the name is not known
    }

    /** Settings > Models: a provider named "Sarvam" (or the agent's own choice) answers callers who speak Hindi, Gujarati, etc. */
    public static function indicLlm(Agent $agent): ?array
    {
        if (! empty($agent->settings['language']['indic_llm']['provider'])) {
            return array_merge(static::llm($agent), $agent->settings['language']['indic_llm']);
        }
        $p = collect(\App\Support\Conf::providers($agent->workspace_id))->first(fn ($p) => str_contains(strtolower(($p['base_url'] ?? '').' '.($p['name'] ?? '')), 'sarvam') && ! empty($p['api_key']));

        return $p ? array_merge(static::llm($agent), ['provider' => $p['id'], 'model' => 'sarvam-105b', 'timeout' => 30]) : null;
    }

    public static function llm(Agent $agent): array
    {
        return array_merge(Llm::DEFAULT, array_filter($agent->llm ?? [], fn ($v) => $v !== null && $v !== ''), ['timeout' => 90]);
    }

    public static function system(Agent $agent, Call $call, array $knowledge): string
    {
        $vars = static::vars($agent, $call);
        $parts = [static::fill($agent->prompt, $vars)];
        if ($agent->engine === 'flow' && ! empty($agent->flow['nodes'])) {
            $nodes = $agent->flow['nodes'];
            $titles = collect($nodes)->pluck('title', 'id');
            $steps = [];
            foreach ($nodes as $i => $n) {
                $line = ($i + 1).'. '.($n['title'] ?? 'Step').': '.match ($n['type'] ?? 'conversation') {
                    'end' => 'say a short goodbye and end the call with <<end_call>>.',
                    'transfer' => static::fill($n['instruction'] ?? '', $vars).' Then transfer with <<transfer_call>>.',
                    default => static::fill($n['instruction'] ?? '', $vars),
                };
                foreach ($n['edges'] ?? [] as $e) {
                    if (! empty($e['when'])) {
                        $line .= "\n   - If {$e['when']}, go to \"".($titles[$e['to']] ?? 'next step').'"';
                    }
                }
                $steps[] = $line;
            }
            $parts[] = "## Conversation steps\nFollow these steps in order, one at a time. Stay in the current step until it is done.\n".implode("\n", $steps);
        }
        if ($h = Catalog::handbookPrompt($agent->handbook ?? [])) {
            $parts[] = $h;
        }
        $voice = $call->channel !== 'chat';
        $parts[] = "## Conversation rules\n- ".($voice ? 'This is a live phone call. Reply with what you would say out loud: short, natural, no markdown, no lists, no emojis.' : 'This is a text chat. Keep replies short and friendly.')
            ."\n- If the caller asks a question, answer it first (from the knowledge below when it has the answer), then continue with your own questions."
            ."\n- Language: ".static::languageName($agent->language).'.';
        if ($call->contact?->memory && ($agent->settings['memory']['use'] ?? true)) {
            $parts[] = "## What we know from earlier conversations with this person\n".$call->contact->memory;
        }
        if (($agent->voice['provider'] ?? '') === 'modal') { // Hindi and Gujarati verbs change with the speaker, so match the chosen voice
            $man = in_array($agent->voice['voice_id'] ?? '', ['arjun', 'rohan', 'kabir']);
            $parts[] = 'You speak with a '.($man ? 'man' : 'woman').'\'s voice: in Hindi and Gujarati always use '.($man ? 'masculine forms for yourself, such as "कर सकता हूँ"' : 'feminine forms for yourself, such as "कर सकती हूँ"').'.';
        }
        $tools = static::toolsText($agent);
        if ($tools) {
            $parts[] = $tools;
        }

        return implode("\n\n", array_filter($parts));
    }

    /**
     * What changes every turn (time, matching knowledge) goes in a separate note right before the caller's words,
     * so the long fixed part above stays the same and the model can reuse it instead of re-reading it each turn.
     */
    public static function turnNote(Agent $agent, Call $call, array $knowledge, string $userText = ''): string
    {
        $note = 'Current time: '.static::vars($agent, $call)['current_time'].'.';
        $kept = static::keptLanguage($agent, $call, $userText);
        if ($kept) {
            $name = static::languageName($kept['code']);
            $note .= "\nThis call is in $name. Reply only in $name".($kept['code'] === 'en-IN' ? '' : ', written in its own script').'. Keep to it even if the caller\'s words look like another language'
                .' (they are written down by a machine and may be misheard). This overrides the language rule above. Change only when the caller asks for another language.';
        } elseif ($agent->language === 'multi') { // say plainly which language to answer in: small models drift otherwise
            $note .= "\n".match (true) {
                (bool) preg_match('/[\x{0A80}-\x{0AFF}]/u', $userText) => 'The caller is speaking Gujarati: reply in Gujarati, written in Gujarati script.',
                (bool) preg_match('/[\x{0900}-\x{097F}]/u', $userText) => 'The caller is speaking Hindi: reply in Hindi, written in Devanagari script.',
                (bool) preg_match('/[\x{0980}-\x{0D7F}]/u', $userText) => 'Reply in the caller\'s language, in its own script.',
                default => 'The caller is speaking English: reply in English.',
            };
        }
        // Agents with settings.no_repeat are told every turn what they already said, so they move on instead of asking the same thing again.
        if (! empty($agent->settings['no_repeat'])) {
            $turn = collect($call->transcript ?? [])->where('role', 'agent')->count();
            $ideas = array_values((array) ($agent->settings['turn_ideas'] ?? []));
            $note .= "\n".trim((string) ($agent->settings['turn_reminder'] ?? ''))
                .($ideas && $turn ? "\n- If you suggest the app in this reply, use this reason, in the caller's language: ".$ideas[($turn - 1) % count($ideas)] : '');
        }
        if ($knowledge) {
            $note .= "\n\n## Knowledge (use it to answer; do not mention that you have documents)\n".implode("\n---\n", $knowledge);
        }

        return $note;
    }

    /**
     * Agents with settings.keep_language stay in one language: the one the caller asked for, else the one they clearly speak.
     * @return array{code:string, asked:bool}|null
     */
    /** The language a multilingual agent starts the call in (settings.start_language), or null for English. */
    public static function startLanguage(Agent $agent): ?string
    {
        $l = $agent->settings['start_language'] ?? null;

        return $agent->language === 'multi' && in_array($l, ['hi-IN', 'gu-IN'], true) ? $l : null;
    }

    public static function keptLanguage(Agent $agent, Call $call, string $userText = ''): ?array
    {
        if (empty($agent->settings['keep_language']) || $agent->language !== 'multi') {
            return null;
        }
        $names = ['gu-IN' => 'gujarati|gujrati|gujarathi|gujrathi|gujarat?i|गुजराती|गुजरादी|गुजरती|गुजराथी|गुज्राती|ગુજરાતી|ગુજરાતિ|ગુજરાથી', 'hi-IN' => 'hindi|हिंदी|हिन्दी|हिंदि|હિન્દી|હિંદી', 'en-IN' => 'english|इंग्लिश|अंग्रेज़ी|अंग्रेजी|इंगलिश|ઇંગ્લિશ|ઈંગ્લિશ|ઇંગ્લીશ|ઈંગ્લીશ|અંગ્રેજી'];
        $now = static::startLanguage($agent); // the call starts in this language until the caller speaks or asks for another
        $asked = false;
        $english = 0;
        foreach ([...collect($call->transcript ?? [])->where('role', 'user')->pluck('text')->all(), $userText] as $t) {
            $hits = [];
            if (count(preg_split('/\s+/u', trim($t))) <= 16) { // a request is short; a long story may just mention a language
                foreach ($names as $code => $words) {
                    if (preg_match_all("/$words/iu", $t, $m, PREG_OFFSET_CAPTURE)) {
                        $hits[$code] = end($m[0])[1];
                    }
                }
            }
            if ($hits) {
                arsort($hits);
                $now = array_key_first($hits);
                [$asked, $english] = [$now !== 'en-IN', 0]; // back to English = back to following the caller
            } elseif (! $asked) {
                $heard = preg_match('/[\x{0A80}-\x{0AFF}]/u', $t) ? 'gu-IN' : (preg_match('/[\x{0900}-\x{097F}]/u', $t) ? 'hi-IN' : (trim($t) === '' ? null : 'en-IN'));
                $english = $heard === 'en-IN' ? $english + 1 : 0;
                // One English-looking sentence in a Hindi or Gujarati call is usually misheard; two in a row are real.
                if ($heard && ($heard !== 'en-IN' || ! $now || $english >= 2)) {
                    $now = $heard;
                }
            }
        }

        return $now ? ['code' => $now, 'asked' => $asked] : null;
    }

    /** Load the model and read the fixed part of the prompt ahead of time, so the first answer on a call is quick. */
    public static function warm(Agent $agent, Call $call): void
    {
        Llm::chat([['role' => 'system', 'content' => static::system($agent, $call, [])], ['role' => 'user', 'content' => 'Hello']],
            static::llm($agent) + ['num_predict' => 1], $agent->workspace_id);
    }

    protected static function toolsText(Agent $agent): string
    {
        $lines = [];
        foreach ($agent->functions ?? [] as $f) {
            $name = $f['name'] ?? $f['type'];
            $when = trim($f['description'] ?? '');
            $lines[] = match ($f['type']) {
                'end_call' => "- When the conversation is finished, say a short goodbye and put <<end_call>> at the very end of that reply.".($when ? " ($when)" : ''),
                'transfer_call' => "- To transfer the caller to a person, tell them you are connecting them and put <<transfer_call>> at the end.".($when ? " Use it when: $when" : ''),
                'agent_transfer' => "- To hand over to another agent, say so and put <<agent_transfer>> at the end.".($when ? " Use it when: $when" : ''),
                'press_digit' => "- To press keypad digits in a phone menu, reply only with <<press_digit 1>> (the digits to press).",
                'send_sms' => "- To text the caller, say you are sending it and put <<send_sms your message>> at the end.".($when ? " Use it when: $when" : ''),
                'extract_variable' => "- When the caller tells you their ".($f['variable'] ?? 'detail').", put <<save ".($f['variable'] ?? 'detail')."=value>> at the end of your reply.",
                'book_meeting' => "- To book a meeting, agree a day and time and put <<book_meeting day and time>> at the end.".(! empty($f['link']) ? " You can also share this booking link: {$f['link']}" : ''),
                'custom' => "- Tool \"$name\": $when To use it, reply with only <<call $name {json arguments}>>. Arguments: ".json_encode($f['parameters'] ?? new \stdClass()).'. You will then get the result.',
                default => '',
            };
        }
        $lines = array_filter($lines);

        return $lines ? "## Actions you can take\nWrite the action tag exactly as shown. Never read the tags out loud.\n".implode("\n", $lines) : '';
    }

    public static function languageName(?string $code): string
    {
        return [
            'en-IN' => 'English (India)', 'en-US' => 'English (US)', 'en-GB' => 'English (UK)', 'hi-IN' => 'Hindi', 'gu-IN' => 'Gujarati', 'mr-IN' => 'Marathi',
            'ta-IN' => 'Tamil', 'te-IN' => 'Telugu', 'kn-IN' => 'Kannada', 'bn-IN' => 'Bengali', 'ml-IN' => 'Malayalam', 'pa-IN' => 'Punjabi',
            'es-ES' => 'Spanish', 'fr-FR' => 'French', 'de-DE' => 'German', 'ar-AE' => 'Arabic', 'multi' => 'the caller\'s language. Reply in the language of the caller\'s last sentence: English in English, Hindi in Devanagari script (हिंदी), Gujarati in Gujarati script (ગુજરાતી), and so on. Never write Hindi or Gujarati in English letters. Start in English until the caller speaks another language',
        ][$code ?? "en-IN"] ?? $code;
    }

    /**
     * One turn. Returns what the agent says and any action it took.
     * @return array{text:string, actions:array, latency_ms:int, tokens:int, error:?string}
     */
    public static function reply(Agent $agent, Call $call, string $userText): array
    {
        $kb = Knowledge::search($agent->knowledge_base_ids ?? [], $userText, 3);
        $messages = [['role' => 'system', 'content' => static::system($agent, $call, $kb)]];
        foreach ($call->transcript ?? [] as $m) {
            if (in_array($m['role'], ['agent', 'user'])) {
                $messages[] = ['role' => $m['role'] === 'agent' ? 'assistant' : 'user', 'content' => $m['text']];
            } elseif ($m['role'] === 'tool') {
                $messages[] = ['role' => 'system', 'content' => 'Tool result: '.$m['text']];
            }
        }
        $messages[] = ['role' => 'system', 'content' => static::turnNote($agent, $call, $kb, $userText)];
        $messages[] = ['role' => 'user', 'content' => $userText];

        $opt = static::llm($agent);
        // The caller is speaking an Indian language: use the Indian-language model when one is set up (small local models garble Hindi and Gujarati).
        if (preg_match('/[\x{0900}-\x{0D7F}]/u', $userText) && ($indic = static::indicLlm($agent))) {
            $opt = $indic;
        }
        $r = Llm::chat($messages, $opt, $agent->workspace_id);
        $tokens = $r['tokens'];
        $ms = $r['ms'];
        $actions = static::actions($r['text']);
        // A custom function: call it, then let the agent answer with the result.
        foreach ($actions as $a) {
            if ($a['type'] === 'call') {
                $result = static::runCustom($agent, $a['name'], $a['args']);
                $messages[] = ['role' => 'assistant', 'content' => $r['text']];
                $messages[] = ['role' => 'system', 'content' => "Result of {$a['name']}: $result\nNow answer the caller."];
                $r = Llm::chat($messages, $opt, $agent->workspace_id);
                $tokens += $r['tokens'];
                $ms += $r['ms'];
                $actions = array_merge([['type' => 'tool', 'name' => $a['name'], 'args' => $a['args'], 'result' => $result]], static::actions($r['text']));
                break;
            }
        }

        // Agents on Modal: the model now and then answers with nothing. Never leave the caller in silence: ask again, then say a short line.
        $ends = fn ($list) => collect($list)->contains(fn ($x) => in_array($x['type'], ['end_call', 'transfer_call', 'agent_transfer']));
        if (RemoteSpeech::for($agent) && ! $ends($actions) && ! $r['error'] && static::clean($r['text']) === '') {
            \Illuminate\Support\Facades\Log::info('empty answer, asking again', ['call' => $call->uid, 'raw' => mb_substr($r['text'], 0, 200)]);
            array_splice($messages, -1, 0, [['role' => 'system', 'content' => 'Answer the caller now with one or two spoken sentences. Never answer with nothing.']]);
            $r = Llm::chat($messages, $opt, $agent->workspace_id);
            $tokens += $r['tokens'];
            $ms += $r['ms'];
            $actions = array_merge($actions, static::actions($r['text']));
            if (! $ends($actions) && static::clean($r['text']) === '') {
                $r['text'] = ['hi' => 'माफ़ कीजिए, क्या आप फिर से कहेंगे?', 'gu' => 'માફ કરશો, તમે ફરીથી કહેશો?'][substr(static::keptLanguage($agent, $call, $userText)['code'] ?? 'en', 0, 2)] ?? 'Sorry, could you say that again?';
            }
        }

        // Agents on Modal: a reply that asks something is waiting for an answer, so it must not end the call.
        if (RemoteSpeech::for($agent) && preg_match('/\?\s*$/u', static::clean($r['text']))) {
            $actions = array_values(array_filter($actions, fn ($a) => $a['type'] !== 'end_call'));
        }

        // Small models sometimes forget the end tag: a clear goodbye after the caller's own goodbye ends the call.
        $hasEnd = collect($agent->functions ?? [])->contains(fn ($f) => ($f['type'] ?? '') === 'end_call');
        if ($hasEnd && ! collect($actions)->contains(fn ($a) => in_array($a['type'], ['end_call', 'transfer_call', 'agent_transfer']))
            && preg_match('/\\b(bye|goodbye|that\'s all|that is all|nothing else|no more questions)\\b/i', $userText)
            && preg_match('/\\b(bye|goodbye|have a (great|good|nice) (day|evening))\\b/i', $r['text'])) {
            $actions[] = ['type' => 'end_call', 'value' => ''];
        }

        // A whole sentence she already said is left out, as long as something is left to say. Not when the caller did not hear it.
        if (! empty($agent->settings['no_repeat']) && ! preg_match('/^\W*(what|sorry|pardon|repeat|again|say that again|hello|क्या|फिर से|શું|ફરીથી)\W*$/iu', $userText)) {
            $split = fn ($t) => preg_split('/(?<=[.!?।])\s+/u', trim($t), -1, PREG_SPLIT_NO_EMPTY);
            $said = collect($call->transcript ?? [])->where('role', 'agent')->flatMap(fn ($m) => $split($m['text']));
            $new = array_filter($split(static::clean($r['text'])), fn ($x) => mb_strlen($x) <= 25 || ! $said->contains($x));
            if (mb_strlen(implode(' ', $new)) > 15) {
                $r['text'] = implode(' ', $new);
            }
        }

        return ['text' => static::clean($r['text']), 'actions' => $actions, 'latency_ms' => $ms, 'tokens' => $tokens, 'error' => $r['error']];
    }

    public static function actions(string $text): array
    {
        $out = [];
        preg_match_all('/<<\s*(\w+)\s*(.*?)\s*>>/s', $text, $m, PREG_SET_ORDER);
        foreach ($m as $x) {
            [$all, $name, $rest] = $x;
            if ($name === 'call') {
                $fn = strtok($rest, ' ');
                $json = trim(substr($rest, strlen($fn)));
                $out[] = ['type' => 'call', 'name' => $fn, 'args' => json_decode($json ?: '{}', true) ?: []];
            } elseif ($name === 'save' && str_contains($rest, '=')) {
                [$k, $v] = array_map('trim', explode('=', $rest, 2));
                $out[] = ['type' => 'save', 'key' => $k, 'value' => $v];
            } else {
                $out[] = ['type' => $name, 'value' => $rest];
            }
        }

        return $out;
    }

    public static function clean(string $text): string
    {
        $t = preg_replace('/<<.*?>>/s', '', $text);
        $t = preg_replace('/\*\*|__|`|#+\s/', '', $t);

        return trim(preg_replace('/\s+/', ' ', $t));
    }

    protected static function runCustom(Agent $agent, string $name, array $args): string
    {
        $f = collect($agent->functions ?? [])->first(fn ($f) => $f['type'] === 'custom' && ($f['name'] ?? '') === $name);
        if (! $f || empty($f['url'])) {
            return 'This tool is not set up.';
        }
        try {
            $req = Http::timeout((int) ($f['timeout'] ?? 10))->acceptJson();
            $r = strtoupper($f['method'] ?? 'POST') === 'GET' ? $req->get($f['url'], $args) : $req->post($f['url'], ['name' => $name, 'args' => $args]);

            return mb_substr($r->body(), 0, 3000);
        } catch (\Throwable $e) {
            return 'The tool did not answer: '.$e->getMessage();
        }
    }
}
