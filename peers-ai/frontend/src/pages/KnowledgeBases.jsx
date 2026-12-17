import { useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { BookOpen, Plus, Globe, Upload, FileText, Trash2, RefreshCw, Search, ArrowLeft, AlertTriangle, Pencil } from 'lucide-react'
import { del, get, post, put, timeAgo, upload } from '../lib/api'
import { Badge, Confirm, Drawer, Empty, Field, Loading, Menu, MenuItem, Modal, PageHeader, Spinner, Toggle, cx, useAction, useLoad } from '../components/ui'

export default function KnowledgeBases() {
  const { id } = useParams()
  return id ? <KbDetail id={id} /> : <KbList />
}

function KbList() {
  const { data, loading, reload } = useLoad(() => get('/knowledge-bases'), [])
  const [add, setAdd] = useState(false)
  const nav = useNavigate()
  if (loading) return <Loading />
  return (
    <div>
      <PageHeader icon={BookOpen} title="Knowledge base" subtitle="Web pages, files and notes your agents answer from." actions={<button className="btn-primary" onClick={() => setAdd(true)}><Plus className="h-4 w-4" />New knowledge base</button>} />
      {!data.length ? <div className="card"><Empty icon={BookOpen} title="No knowledge base yet" text="Add your website pages, a price list PDF or a few notes. Agents use them to answer questions." action={<button className="btn-primary" onClick={() => setAdd(true)}><Plus className="h-4 w-4" />New knowledge base</button>} /></div> : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.map((k) => (
            <button key={k.id} onClick={() => nav(`/knowledge-base/${k.id}`)} className="card p-4 text-left transition hover:ring-2 hover:ring-brand-300">
              <div className="mb-2 flex items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-50 text-brand-700 dark:bg-ink-800"><BookOpen className="h-4 w-4" /></span><span className="flex-1 truncate font-semibold">{k.name}</span></div>
              <div className="text-xs text-slate-500">{k.docs_count} sources · {k.chunks_count} passages · updated {timeAgo(k.updated_at)}</div>
            </button>
          ))}
        </div>
      )}
      <AddSources open={add} onClose={() => setAdd(false)} onDone={(kb) => { reload(); nav(`/knowledge-base/${kb.id}`) }} />
    </div>
  )
}

function KbDetail({ id }) {
  const { data: kb, loading, reload, setData } = useLoad(() => get(`/knowledge-bases/${id}`), [id])
  const [add, setAdd] = useState(false)
  const [doc, setDoc] = useState(null)
  const [q, setQ] = useState('')
  const [hits, setHits] = useState(null)
  const [confirm, setConfirm] = useState(false)
  const [rename, setRename] = useState(null)
  const [run, busy] = useAction()
  const nav = useNavigate()
  if (loading || !kb) return <Loading />
  const icon = { url: Globe, file: Upload, text: FileText }
  return (
    <div>
      <button className="btn-ghost btn-sm mb-2" onClick={() => nav('/knowledge-base')}><ArrowLeft className="h-4 w-4" />All knowledge bases</button>
      <PageHeader icon={BookOpen} title={kb.name} subtitle={`${kb.docs.length} sources · ${kb.chunks_count} passages`} actions={<>
        <button className="btn-secondary" disabled={busy} onClick={() => run(() => post(`/knowledge-bases/${id}/refresh`), 'Web pages read again').then(setData)}>{busy ? <Spinner /> : <RefreshCw className="h-4 w-4" />}Refresh web pages</button>
        <Menu trigger={<button className="btn-secondary">More</button>}>
          <MenuItem icon={Pencil} onClick={() => setRename(kb.name)}>Rename</MenuItem>
          <MenuItem icon={Trash2} danger onClick={() => setConfirm(true)}>Delete</MenuItem>
        </Menu>
        <button className="btn-primary" onClick={() => setAdd(true)}><Plus className="h-4 w-4" />Add sources</button>
      </>} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="card lg:col-span-2">
          {!kb.docs.length ? <Empty title="No sources yet" action={<button className="btn-primary" onClick={() => setAdd(true)}>Add sources</button>} /> : (
            <table className="table">
              <thead><tr><th>Source</th><th>Size</th><th>Added</th><th /></tr></thead>
              <tbody>{kb.docs.map((d) => { const I = icon[d.type] || FileText; return (
                <tr key={d.id} className="cursor-pointer" onClick={() => get(`/knowledge-bases/${id}/docs/${d.id}`).then(setDoc)}>
                  <td><div className="flex items-center gap-2"><I className="h-4 w-4 shrink-0 text-slate-400" /><div className="min-w-0"><div className="truncate font-medium">{d.title}</div>{d.type === 'url' && <div className="truncate text-xs text-slate-400">{d.source}</div>}{d.status === 'error' && <div className="flex items-center gap-1 text-xs text-rose-600"><AlertTriangle className="h-3 w-3" />{d.error}</div>}</div></div></td>
                  <td className="text-xs text-slate-500">{d.chars ? `${Math.round(d.chars / 100) / 10}k chars` : '—'}</td>
                  <td className="text-xs text-slate-500">{timeAgo(d.created_at)}</td>
                  <td onClick={(e) => e.stopPropagation()}><button className="btn-ghost btn-sm" title="Remove" onClick={() => run(() => del(`/knowledge-bases/${id}/docs/${d.id}`), 'Removed').then(setData)}><Trash2 className="h-3.5 w-3.5" /></button></td>
                </tr>) })}</tbody>
            </table>
          )}
        </div>
        <div className="card p-4">
          <div className="mb-2 font-semibold">Try a question</div>
          <p className="mb-2 text-xs text-slate-500">See which passages an agent would use to answer.</p>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); q.trim() && get(`/knowledge-bases/${id}/search?q=${encodeURIComponent(q)}`).then((r) => setHits(r.results)) }}>
            <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="What are your prices?" /><button className="btn-primary"><Search className="h-4 w-4" /></button>
          </form>
          {hits && <div className="mt-3 space-y-2">{!hits.length && <p className="text-xs text-slate-500">Nothing relevant found.</p>}{hits.map((h, i) => <div key={i} className="rounded-xl bg-slate-50 p-2 text-xs dark:bg-ink-800">{h.slice(0, 500)}{h.length > 500 && '…'}</div>)}</div>}
        </div>
      </div>
      <AddSources open={add} kb={kb} onClose={() => setAdd(false)} onDone={(k) => setData(k)} />
      <Drawer open={!!doc} onClose={() => setDoc(null)} title={doc?.title} width="max-w-2xl">
        {doc?.source && <a href={doc.source.startsWith('http') ? doc.source : undefined} target="_blank" rel="noreferrer" className="mb-3 block truncate text-xs text-brand-700">{doc.source}</a>}
        <pre className="whitespace-pre-wrap font-sans text-sm text-slate-700 dark:text-slate-300">{doc?.content}</pre>
      </Drawer>
      <Confirm open={confirm} danger title="Delete knowledge base?" text="Agents using it will stop answering from it." confirmLabel="Delete" onClose={() => setConfirm(false)} onConfirm={() => run(() => del(`/knowledge-bases/${id}`), 'Deleted').then(() => nav('/knowledge-base'))} />
      <Modal open={rename !== null} onClose={() => setRename(null)} title="Rename" size="sm" footer={<><button className="btn-secondary" onClick={() => setRename(null)}>Cancel</button><button className="btn-primary" disabled={!rename?.trim()} onClick={() => run(() => put(`/knowledge-bases/${id}`, { name: rename }), 'Renamed').then((k) => { setData(k); setRename(null) })}>Save</button></>}>
        <input className="input" value={rename || ''} onChange={(e) => setRename(e.target.value)} />
      </Modal>
    </div>
  )
}

function AddSources({ open, kb, onClose, onDone }) {
  const [tab, setTab] = useState('url')
  const [name, setName] = useState('')
  const [urls, setUrls] = useState('')
  const [crawl, setCrawl] = useState(false)
  const [texts, setTexts] = useState([{ title: '', content: '' }])
  const [files, setFiles] = useState([])
  const [run, busy] = useAction()
  const fileRef = useRef(null)
  const reset = () => { setName(''); setUrls(''); setTexts([{ title: '', content: '' }]); setFiles([]); setCrawl(false) }
  const submit = async () => {
    const fd = new FormData()
    if (!kb) fd.append('name', name)
    urls.split(/\s+/).filter(Boolean).forEach((u, i) => fd.append(`urls[${i}]`, u))
    if (crawl) fd.append('crawl', '1')
    texts.filter((t) => t.content.trim()).forEach((t, i) => { fd.append(`texts[${i}][title]`, t.title || 'Note'); fd.append(`texts[${i}][content]`, t.content) })
    files.forEach((f) => fd.append('files[]', f))
    const r = await run(() => upload(kb ? `/knowledge-bases/${kb.id}/docs` : '/knowledge-bases', fd), 'Sources added')
    reset(); onClose(); onDone(r)
  }
  const hasAny = urls.trim() || files.length || texts.some((t) => t.content.trim())
  return (
    <Modal open={open} onClose={onClose} size="lg" title={kb ? 'Add sources' : 'New knowledge base'} subtitle="Mix web pages, files and text as you like."
      footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || (!kb && !name.trim()) || (kb && !hasAny)} onClick={submit}>{busy && <Spinner />}{busy ? 'Reading…' : kb ? 'Add' : 'Create'}</button></>}>
      {!kb && <Field label="Name" className="mb-4"><input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Company FAQ" /></Field>}
      <div className="mb-3 flex gap-1 border-b border-slate-200 dark:border-ink-800">
        {[['url', Globe, 'Web pages'], ['file', Upload, 'Files'], ['text', FileText, 'Text']].map(([v, I, l]) => <button key={v} onClick={() => setTab(v)} className={cx('tab flex items-center gap-1.5', tab === v && 'tab-active')}><I className="h-4 w-4" />{l}</button>)}
      </div>
      {tab === 'url' && <div className="space-y-3">
        <Field label="Page addresses, one per line"><textarea className="input" rows={5} value={urls} onChange={(e) => setUrls(e.target.value)} placeholder={'https://yourcompany.com/pricing\nhttps://yourcompany.com/faq'} /></Field>
        <Toggle checked={crawl} onChange={setCrawl} label="Also read linked pages on the same site" description="Reads up to 15 pages from each address." />
      </div>}
      {tab === 'file' && <div>
        <input ref={fileRef} type="file" multiple className="hidden" accept=".pdf,.txt,.md,.csv,.docx,.html,.htm,.json" onChange={(e) => setFiles([...files, ...e.target.files])} />
        <button className="flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed border-slate-200 p-8 text-sm text-slate-500 hover:border-brand-300 dark:border-ink-800" onClick={() => fileRef.current.click()}><Upload className="h-6 w-6" />Choose files: PDF, Word, text, CSV, HTML (up to 50 MB each)</button>
        {files.map((f, i) => <div key={i} className="mt-2 flex items-center gap-2 text-sm"><FileText className="h-4 w-4 text-slate-400" /><span className="flex-1 truncate">{f.name}</span><Badge>{Math.round(f.size / 1024)} KB</Badge><button onClick={() => setFiles(files.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5 text-slate-400" /></button></div>)}
      </div>}
      {tab === 'text' && <div className="space-y-3">
        {texts.map((t, i) => <div key={i} className="space-y-1.5 rounded-xl border border-slate-200 p-3 dark:border-ink-800">
          <input className="input" placeholder="Title" value={t.title} onChange={(e) => setTexts(texts.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />
          <textarea className="input" rows={5} placeholder="Paste or write the content" value={t.content} onChange={(e) => setTexts(texts.map((x, j) => (j === i ? { ...x, content: e.target.value } : x)))} />
        </div>)}
        <button className="btn-secondary btn-sm" onClick={() => setTexts([...texts, { title: '', content: '' }])}><Plus className="h-3.5 w-3.5" />Another text</button>
      </div>}
    </Modal>
  )
}
