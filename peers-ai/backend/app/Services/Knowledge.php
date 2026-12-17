<?php

namespace App\Services;

use App\Models\KbChunk;
use App\Models\KbDoc;
use App\Models\KnowledgeBase;

/** Knowledge base documents: split into chunks, embedded, and searched during calls. */
class Knowledge
{
    public static function addDoc(KnowledgeBase $kb, string $type, string $title, ?string $source, string $content): KbDoc
    {
        $content = trim(preg_replace("/\n{3,}/", "\n\n", $content));
        $doc = $kb->docs()->create(['type' => $type, 'title' => mb_substr($title ?: ($source ?: 'Text'), 0, 250), 'source' => $source, 'content' => $content, 'chars' => mb_strlen($content), 'status' => 'ready']);
        static::index($doc);

        return $doc;
    }

    public static function index(KbDoc $doc): void
    {
        KbChunk::where('doc_id', $doc->id)->delete();
        foreach (static::split($doc->content ?? '') as $piece) {
            KbChunk::create([
                'knowledge_base_id' => $doc->knowledge_base_id, 'doc_id' => $doc->id,
                'content' => ($doc->title ? "[{$doc->title}]\n" : '').$piece,
                'embedding' => Llm::embed($piece),
            ]);
        }
    }

    /** About 900-character pieces, cut at line or sentence ends, with a little overlap. */
    public static function split(string $text, int $size = 900): array
    {
        $text = trim($text);
        if ($text === '') {
            return [];
        }
        $parts = preg_split('/(?<=[.!?])\s+|\n+/', $text);
        $out = [];
        $cur = '';
        foreach ($parts as $p) {
            $p = trim($p);
            if ($p === '') {
                continue;
            }
            if (mb_strlen($cur) + mb_strlen($p) > $size && $cur !== '') {
                $out[] = $cur;
                $tail = mb_substr($cur, -150);
                $cur = $tail.' '.$p;
            } else {
                $cur = $cur === '' ? $p : $cur.' '.$p;
            }
        }
        if ($cur !== '') {
            $out[] = $cur;
        }

        return $out;
    }

    /** Best matching chunks for a question across the given knowledge bases. */
    public static function search(array $kbIds, string $query, int $k = 3): array
    {
        if (! $kbIds || trim($query) === '') {
            return [];
        }
        $chunks = KbChunk::whereIn('knowledge_base_id', $kbIds)->get(['id', 'content', 'embedding']);
        if ($chunks->isEmpty()) {
            return [];
        }
        $q = Llm::embed($query);
        $words = array_filter(preg_split('/\W+/u', mb_strtolower($query)), fn ($w) => mb_strlen($w) > 2);
        $scored = $chunks->map(function ($c) use ($q, $words) {
            $s = 0.0;
            if ($q && $c->embedding) {
                $s = static::cosine($q, $c->embedding);
            }
            $lc = mb_strtolower($c->content);
            $hits = 0;
            foreach ($words as $w) {
                $hits += substr_count($lc, $w) > 0 ? 1 : 0;
            }
            $s += $words ? 0.15 * $hits / count($words) : 0;

            return ['content' => $c->content, 'score' => $s];
        })->sortByDesc('score')->take($k)->values();

        return $scored->filter(fn ($c) => $c['score'] > 0.05)->pluck('content')->all();
    }

    public static function cosine(array $a, array $b): float
    {
        $dot = $na = $nb = 0.0;
        $n = min(count($a), count($b));
        for ($i = 0; $i < $n; $i++) {
            $dot += $a[$i] * $b[$i];
            $na += $a[$i] * $a[$i];
            $nb += $b[$i] * $b[$i];
        }

        return $na && $nb ? $dot / (sqrt($na) * sqrt($nb)) : 0.0;
    }

    /** Plain text from an uploaded file. */
    public static function fileText(string $path, string $name): string
    {
        $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
        if ($ext === 'pdf') {
            return (new \Smalot\PdfParser\Parser())->parseFile($path)->getText();
        }
        if ($ext === 'docx') {
            $zip = new \ZipArchive();
            if ($zip->open($path) === true) {
                $xml = $zip->getFromName('word/document.xml') ?: '';
                $zip->close();

                return trim(html_entity_decode(strip_tags(str_replace(['</w:p>', '<w:br/>'], "\n", $xml))));
            }

            return '';
        }
        if (in_array($ext, ['html', 'htm'])) {
            return Crawler::parse(file_get_contents($path), 'https://local/')['text'];
        }

        return (string) file_get_contents($path); // txt, md, csv, json
    }
}
