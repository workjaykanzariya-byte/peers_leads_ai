<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\KbDoc;
use App\Models\KnowledgeBase;
use App\Services\Crawler;
use App\Services\Knowledge;
use App\Support\Ws;
use Illuminate\Http\Request;

class KnowledgeController extends Controller
{
    public function index()
    {
        return KnowledgeBase::where('workspace_id', Ws::id())->withCount(['docs', 'chunks'])->orderByDesc('updated_at')->get();
    }

    public function show(KnowledgeBase $kb)
    {
        return $kb->load(['docs' => fn ($q) => $q->select('id', 'knowledge_base_id', 'type', 'title', 'source', 'status', 'chars', 'error', 'created_at', 'updated_at')->orderBy('id')])->loadCount('chunks');
    }

    public function store(Request $r)
    {
        $d = $r->validate(['name' => 'required|string|max:120']);
        $kb = KnowledgeBase::create(['workspace_id' => Ws::id(), 'name' => $d['name'], 'status' => 'ready']);
        $this->addFrom($r, $kb);

        return $this->show($kb);
    }

    public function update(Request $r, KnowledgeBase $kb)
    {
        $kb->update($r->validate(['name' => 'required|string|max:120']));

        return $this->show($kb);
    }

    public function destroy(KnowledgeBase $kb)
    {
        $kb->delete();

        return ['ok' => true];
    }

    /** Add web pages, text or files. */
    public function add(Request $r, KnowledgeBase $kb)
    {
        $this->addFrom($r, $kb);
        $kb->touch();

        return $this->show($kb);
    }

    protected function addFrom(Request $r, KnowledgeBase $kb): void
    {
        $r->validate([
            'urls' => 'nullable|array|max:50', 'urls.*' => 'string|max:2000', 'crawl' => 'nullable|boolean',
            'texts' => 'nullable|array', 'texts.*.title' => 'nullable|string|max:200', 'texts.*.content' => 'required_with:texts|string|max:200000',
            'files' => 'nullable|array', 'files.*' => 'file|max:51200|mimes:pdf,txt,md,csv,docx,html,htm,json',
        ]);
        foreach ((array) $r->input('urls', []) as $u) {
            if (! trim($u)) {
                continue;
            }
            $pages = $r->boolean('crawl') ? Crawler::site($u, 15) : array_filter([($p = Crawler::page(Crawler::normal($u))) ? ['url' => Crawler::normal($u), 'title' => $p['title'], 'text' => $p['text']] : null]);
            if (! $pages) {
                $kb->docs()->create(['type' => 'url', 'title' => $u, 'source' => $u, 'status' => 'error', 'error' => 'Could not read this page.']);
            }
            foreach ($pages as $p) {
                Knowledge::addDoc($kb, 'url', $p['title'] ?: $p['url'], $p['url'], mb_substr($p['text'], 0, 40000));
            }
        }
        foreach ((array) $r->input('texts', []) as $t) {
            Knowledge::addDoc($kb, 'text', $t['title'] ?? 'Text', null, $t['content']);
        }
        foreach ((array) $r->file('files', []) as $f) {
            try {
                Knowledge::addDoc($kb, 'file', $f->getClientOriginalName(), $f->getClientOriginalName(), Knowledge::fileText($f->getRealPath(), $f->getClientOriginalName()));
            } catch (\Throwable $e) {
                $kb->docs()->create(['type' => 'file', 'title' => $f->getClientOriginalName(), 'status' => 'error', 'error' => 'Could not read this file: '.$e->getMessage()]);
            }
        }
    }

    public function docShow(KnowledgeBase $kb, KbDoc $doc)
    {
        abort_if($doc->knowledge_base_id !== $kb->id, 404);

        return $doc;
    }

    public function docDestroy(KnowledgeBase $kb, KbDoc $doc)
    {
        abort_if($doc->knowledge_base_id !== $kb->id, 404);
        $doc->delete();

        return $this->show($kb);
    }

    /** Read web pages again to pick up changes on the site. */
    public function refresh(KnowledgeBase $kb)
    {
        foreach ($kb->docs()->where('type', 'url')->get() as $doc) {
            $p = Crawler::page($doc->source);
            if ($p) {
                $doc->update(['content' => mb_substr($p['text'], 0, 40000), 'chars' => mb_strlen($p['text']), 'status' => 'ready', 'error' => null, 'title' => $p['title'] ?: $doc->title]);
                Knowledge::index($doc);
            } else {
                $doc->update(['status' => 'error', 'error' => 'Could not read this page.']);
            }
        }
        $kb->touch();

        return $this->show($kb);
    }

    public function search(Request $r, KnowledgeBase $kb)
    {
        return ['results' => Knowledge::search([$kb->id], (string) $r->input('q'), 5)];
    }
}
