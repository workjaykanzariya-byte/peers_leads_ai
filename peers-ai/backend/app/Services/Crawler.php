<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;

/** Reads a website: the page itself plus pages it links to on the same site. */
class Crawler
{
    /** @return array<int, array{url:string,title:string,text:string}> */
    public static function site(string $url, int $maxPages = 12): array
    {
        $url = static::normal($url);
        $host = parse_url($url, PHP_URL_HOST);
        $queue = [$url];
        $seen = [];
        $pages = [];
        while ($queue && count($pages) < $maxPages) {
            $u = array_shift($queue);
            if (isset($seen[$u])) {
                continue;
            }
            $seen[$u] = true;
            $page = static::page($u);
            if (! $page) {
                continue;
            }
            if (mb_strlen($page['text']) > 80) {
                $pages[] = ['url' => $u, 'title' => $page['title'], 'text' => $page['text']];
            }
            foreach ($page['links'] as $l) {
                if (parse_url($l, PHP_URL_HOST) === $host && ! isset($seen[$l]) && ! preg_match('/\.(pdf|jpe?g|png|gif|svg|webp|zip|mp4|mp3|css|js)(\?|$)/i', $l)) {
                    $queue[] = $l;
                }
            }
        }

        return $pages;
    }

    /** @return array{title:string,text:string,links:array}|null */
    public static function page(string $url): ?array
    {
        try {
            $r = Http::timeout(20)->withHeaders(['User-Agent' => 'Mozilla/5.0 (compatible; PeersAI-KnowledgeReader/1.0)', 'Accept' => 'text/html,*/*'])->get($url);
            if (! $r->successful() || ! str_contains(strtolower($r->header('Content-Type')), 'html')) {
                return null;
            }

            return static::parse($r->body(), $url);
        } catch (\Throwable) {
            return null;
        }
    }

    public static function parse(string $html, string $base): array
    {
        libxml_use_internal_errors(true);
        $dom = new \DOMDocument();
        $dom->loadHTML('<?xml encoding="utf-8"?>'.$html);
        $title = trim($dom->getElementsByTagName('title')->item(0)?->textContent ?? '');
        $links = [];
        foreach ($dom->getElementsByTagName('a') as $a) {
            $h = trim($a->getAttribute('href'));
            if ($h === '' || str_starts_with($h, '#') || preg_match('/^(mailto|tel|javascript):/i', $h)) {
                continue;
            }
            $links[] = static::normal(static::absolute($h, $base));
        }
        foreach (['script', 'style', 'noscript', 'svg', 'iframe', 'template'] as $tag) {
            $nodes = $dom->getElementsByTagName($tag);
            for ($i = $nodes->length - 1; $i >= 0; $i--) {
                $nodes->item($i)->parentNode->removeChild($nodes->item($i));
            }
        }
        $body = $dom->getElementsByTagName('body')->item(0);
        $text = '';
        if ($body) {
            $text = static::textOf($body);
        }
        $text = preg_replace("/[ \t]+/", ' ', $text);
        $text = preg_replace("/\n\s*\n+/", "\n", $text);
        $meta = '';
        foreach ($dom->getElementsByTagName('meta') as $m) {
            if (in_array(strtolower($m->getAttribute('name')), ['description', 'og:description']) && $m->getAttribute('content')) {
                $meta = trim($m->getAttribute('content'));
            }
        }

        return ['title' => $title, 'text' => trim(($meta ? $meta."\n" : '').$text), 'links' => array_values(array_unique($links))];
    }

    protected static function textOf(\DOMNode $n): string
    {
        $block = ['p', 'div', 'section', 'article', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'br', 'tr', 'header', 'footer', 'main', 'ul', 'ol', 'table', 'nav', 'aside'];
        $out = '';
        foreach ($n->childNodes as $c) {
            if ($c->nodeType === XML_TEXT_NODE) {
                $out .= $c->textContent;
            } elseif ($c->nodeType === XML_ELEMENT_NODE) {
                $inner = static::textOf($c);
                $out .= in_array(strtolower($c->nodeName), $block) ? "\n".$inner."\n" : $inner;
            }
        }

        return $out;
    }

    public static function absolute(string $href, string $base): string
    {
        if (preg_match('#^https?://#i', $href)) {
            return $href;
        }
        $b = parse_url($base);
        $root = ($b['scheme'] ?? 'https').'://'.($b['host'] ?? '');
        if (str_starts_with($href, '//')) {
            return ($b['scheme'] ?? 'https').':'.$href;
        }
        if (str_starts_with($href, '/')) {
            return $root.$href;
        }
        $dir = preg_replace('#/[^/]*$#', '/', $b['path'] ?? '/');

        return $root.$dir.$href;
    }

    public static function normal(string $url): string
    {
        $url = trim($url);
        if (! preg_match('#^https?://#i', $url)) {
            $url = 'https://'.$url;
        }
        $url = preg_replace('/#.*$/', '', $url);

        return rtrim($url, '/') ?: $url;
    }
}
