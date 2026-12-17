import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bot, Plus, Search, Folder, FolderPlus, MoreHorizontal, Copy, Trash2, Download, Upload, Pencil, AudioLines, MessageSquare, Sparkles, FileText, GitBranch, ListTree } from 'lucide-react'
import { del, download, get, post, put, timeAgo } from '../lib/api'
import { Badge, Confirm, Empty, Loading, Menu, MenuItem, Modal, PageHeader, Spinner, cx, useAction, useLoad, useToast } from '../components/ui'

export default function Agents() {
  const [folder, setFolder] = useState('')
  const [search, setSearch] = useState('')
  const { data, loading, reload } = useLoad(() => get('/agents'), [])
  const [create, setCreate] = useState(false)
  const [confirm, setConfirm] = useState(null)
  const [folderModal, setFolderModal] = useState(null)
  const [run, busy] = useAction()
  const nav = useNavigate()
  const toast = useToast()
  const file = useRef(null)

  const agents = useMemo(() => (data?.agents || []).filter((a) => (!folder || String(a.folder_id) === folder) && (!search || a.name.toLowerCase().includes(search.toLowerCase()))), [data, folder, search])

  const importFile = async (e) => {
    const f = e.target.files[0]
    e.target.value = ''
    if (!f) return
    try {
      const json = JSON.parse(await f.text())
      const a = await run(() => post('/agents/import', { agent: json }), 'Agent imported')
      nav(`/agents/${a.id}`)
    } catch (x) { if (x instanceof SyntaxError) toast('That file is not an agent export (JSON).', 'error') }
  }

  if (loading) return <Loading />
  return (
    <div>
      <PageHeader icon={Bot} title="Agents" subtitle="Voice and chat agents that talk to your callers and customers."
        actions={<>
          <input type="file" ref={file} accept=".json" className="hidden" onChange={importFile} />
          <button className="btn-secondary" onClick={() => file.current.click()}><Upload className="h-4 w-4" />Import</button>
          <button className="btn-primary" onClick={() => setCreate(true)}><Plus className="h-4 w-4" />Create an agent</button>
        </>} />
      <div className="flex gap-5">
        <div className="w-52 shrink-0 space-y-1">
          <button className={cx('flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium', !folder ? 'bg-brand-50 text-brand-800 dark:bg-ink-800 dark:text-brand-200' : 'hover:bg-slate-100 dark:hover:bg-ink-800')} onClick={() => setFolder('')}><Bot className="h-4 w-4" /><span className="flex-1 text-left">All agents</span><span className="text-xs text-slate-400">{data.agents.length}</span></button>
          {data.folders.map((f) => (
            <div key={f.id} className={cx('group flex items-center rounded-xl', folder === String(f.id) ? 'bg-brand-50 text-brand-800 dark:bg-ink-800 dark:text-brand-200' : 'hover:bg-slate-100 dark:hover:bg-ink-800')}>
              <button className="flex flex-1 items-center gap-2 px-3 py-2 text-sm font-medium" onClick={() => setFolder(String(f.id))}><Folder className="h-4 w-4" /><span className="flex-1 truncate text-left">{f.name}</span><span className="text-xs text-slate-400">{f.agents_count}</span></button>
              <Menu trigger={<button className="px-2 py-2 opacity-0 group-hover:opacity-100"><MoreHorizontal className="h-4 w-4" /></button>}>
                <MenuItem icon={Pencil} onClick={() => setFolderModal(f)}>Rename</MenuItem>
                <MenuItem icon={Trash2} danger onClick={() => run(() => del(`/folders/${f.id}`), 'Folder removed. Its agents stay.').then(() => { setFolder(''); reload() })}>Delete folder</MenuItem>
              </Menu>
            </div>
          ))}
          <button className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-slate-500 hover:bg-slate-100 dark:hover:bg-ink-800" onClick={() => setFolderModal({})}><FolderPlus className="h-4 w-4" />New folder</button>
        </div>
        <div className="card min-w-0 flex-1">
          <div className="flex items-center gap-2 border-b border-slate-100 p-3 dark:border-ink-800">
            <div className="relative w-72"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input className="input pl-9" placeholder="Search agents" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
          </div>
          {!agents.length ? <Empty icon={Bot} title="No agents yet" text="Create one from a template, or let AI build it from your website on the Build with AI page." action={<button className="btn-primary" onClick={() => setCreate(true)}><Plus className="h-4 w-4" />Create an agent</button>} /> : (
            <table className="table">
              <thead><tr><th>Agent</th><th>Type</th><th>Phone</th><th>Version</th><th>Edited</th><th /></tr></thead>
              <tbody>
                {agents.map((a) => (
                  <tr key={a.id} className="cursor-pointer" onClick={() => nav(`/agents/${a.id}`)}>
                    <td><div className="flex items-center gap-2.5"><span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-700 dark:bg-ink-800">{a.channel === 'chat' ? <MessageSquare className="h-4 w-4" /> : <AudioLines className="h-4 w-4" />}</span><span className="font-semibold">{a.name}</span></div></td>
                    <td><Badge color={a.channel === 'chat' ? 'blue' : 'teal'}>{a.channel === 'chat' ? 'Chat' : 'Voice'}</Badge> <span className="text-xs text-slate-500">{a.engine === 'flow' ? 'Flow' : 'Single prompt'}</span></td>
                    <td className="text-xs">{a.phones.join(', ') || <span className="text-slate-400">—</span>}</td>
                    <td className="text-xs">{a.published_at ? <Badge color="green">v{a.version}</Badge> : <Badge>Draft</Badge>}</td>
                    <td className="text-xs text-slate-500">{timeAgo(a.updated_at)}{a.edited_by ? ` by ${a.edited_by}` : ''}</td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <Menu trigger={<button className="btn-ghost btn-sm"><MoreHorizontal className="h-4 w-4" /></button>}>
                        <MenuItem icon={Copy} onClick={() => run(() => post(`/agents/${a.id}/duplicate`), 'Agent copied').then(reload)}>Duplicate</MenuItem>
                        <MenuItem icon={Download} onClick={() => download(`/agents/${a.id}/export`, `${a.name}.json`)}>Export</MenuItem>
                        {data.folders.length > 0 && <div className="my-1 border-t border-slate-100 dark:border-ink-800" />}
                        {data.folders.map((f) => <MenuItem key={f.id} icon={Folder} onClick={() => run(() => put(`/agents/${a.id}`, { folder_id: f.id }), `Moved to ${f.name}`).then(reload)}>Move to {f.name}</MenuItem>)}
                        {a.folder_id && <MenuItem icon={Folder} onClick={() => run(() => put(`/agents/${a.id}`, { folder_id: null }), 'Removed from folder').then(reload)}>Remove from folder</MenuItem>}
                        <div className="my-1 border-t border-slate-100 dark:border-ink-800" />
                        <MenuItem icon={Trash2} danger onClick={() => setConfirm(a)}>Delete</MenuItem>
                      </Menu>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
      <CreateAgent open={create} onClose={() => setCreate(false)} folderId={folder} />
      <FolderModal f={folderModal} onClose={() => setFolderModal(null)} onSaved={reload} />
      <Confirm open={!!confirm} danger title="Delete agent?" text={`"${confirm?.name}" and its settings will be deleted. Call history stays.`} confirmLabel="Delete" busy={busy}
        onClose={() => setConfirm(null)} onConfirm={() => run(() => del(`/agents/${confirm.id}`), 'Agent deleted').then(() => { setConfirm(null); reload() })} />
    </div>
  )
}

function FolderModal({ f, onClose, onSaved }) {
  const [name, setName] = useState('')
  const [run, busy] = useAction()
  const open = !!f
  const save = () => run(() => (f.id ? put(`/folders/${f.id}`, { name }) : post('/folders', { name })), 'Saved').then(() => { onSaved(); onClose() })
  return (
    <Modal open={open} onClose={onClose} title={f?.id ? 'Rename folder' : 'New folder'} size="sm" footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!name.trim() || busy} onClick={save}>Save</button></>}>
      <input className="input" autoFocus defaultValue={f?.name} onChange={(e) => setName(e.target.value)} placeholder="Folder name" ref={(el) => el && !name && f?.name && setName(f.name)} />
    </Modal>
  )
}

export function CreateAgent({ open, onClose, folderId }) {
  const [channel, setChannel] = useState('voice')
  const [engine, setEngine] = useState('single_prompt')
  const [cat, setCat] = useState('')
  const [describe, setDescribe] = useState(null)
  const { data: catalog } = useLoad(() => (open ? get('/catalog') : Promise.resolve(null)), [open])
  const [run, busy] = useAction()
  const nav = useNavigate()
  const cats = [...new Set((catalog?.templates || []).map((t) => t.cat))]
  const make = (body) => run(() => post('/agents', { channel, engine, folder_id: folderId || null, ...body }), 'Agent created').then((a) => { onClose(); nav(`/agents/${a.id}`) })

  return (
    <Modal open={open} onClose={onClose} size="xl" title="Create an agent" subtitle="Pick a starting point. You can change everything later.">
      <div className="mb-4 flex flex-wrap gap-3">
        {[['voice', AudioLines, 'Voice agent', 'Talks on phone and web calls'], ['chat', MessageSquare, 'Chat agent', 'Answers by text']].map(([v, I, t, d]) => (
          <button key={v} onClick={() => setChannel(v)} className={cx('flex flex-1 items-center gap-3 rounded-xl border p-3 text-left', channel === v ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30' : 'border-slate-200 hover:bg-slate-50 dark:border-ink-800 dark:hover:bg-ink-800')}>
            <I className="h-5 w-5 text-brand-700" /><span><span className="block text-sm font-semibold">{t}</span><span className="text-xs text-slate-500">{d}</span></span>
          </button>
        ))}
        {[['single_prompt', FileText, 'Single prompt', 'One set of instructions. Best for most agents.'], ['flow', GitBranch, 'Conversation flow', 'Steps and branches on a canvas, for strict scripts.']].map(([v, I, t, d]) => (
          <button key={v} onClick={() => setEngine(v)} className={cx('flex flex-1 items-center gap-3 rounded-xl border p-3 text-left', engine === v ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30' : 'border-slate-200 hover:bg-slate-50 dark:border-ink-800 dark:hover:bg-ink-800')}>
            <I className="h-5 w-5 text-brand-700" /><span><span className="block text-sm font-semibold">{t}</span><span className="text-xs text-slate-500">{d}</span></span>
          </button>
        ))}
      </div>
      {describe !== null ? (
        <div>
          <label className="label">Describe what the agent should do</label>
          <textarea className="input" rows={5} autoFocus value={describe} onChange={(e) => setDescribe(e.target.value)} placeholder="For example: Call people who filled our membership form, tell them about Peers Global, answer questions and book a meeting with our team." />
          <div className="mt-3 flex justify-end gap-2"><button className="btn-secondary" onClick={() => setDescribe(null)}>Back</button><button className="btn-primary" disabled={busy || describe.trim().length < 10} onClick={() => make({ describe })}>{busy ? <Spinner /> : <Sparkles className="h-4 w-4" />}{busy ? 'Writing your agent… (about a minute)' : 'Generate agent'}</button></div>
        </div>
      ) : (
        <>
          <div className="mb-3 grid grid-cols-2 gap-3">
            <button className="card flex items-center gap-3 p-4 text-left hover:ring-2 hover:ring-brand-300" disabled={busy} onClick={() => make({})}><ListTree className="h-6 w-6 text-slate-500" /><span><span className="block font-semibold">Start from scratch</span><span className="text-xs text-slate-500">A blank agent with basic instructions</span></span></button>
            <button className="card flex items-center gap-3 p-4 text-left hover:ring-2 hover:ring-brand-300" onClick={() => setDescribe('')}><Sparkles className="h-6 w-6 text-brand-600" /><span><span className="block font-semibold">Write it with AI</span><span className="text-xs text-slate-500">Describe the job, AI writes the instructions</span></span></button>
          </div>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {['', ...cats].map((c) => <button key={c} onClick={() => setCat(c)} className={cx('rounded-full border px-3 py-1 text-xs font-semibold', cat === c ? 'border-brand-500 bg-brand-50 text-brand-800 dark:bg-brand-900/30 dark:text-brand-200' : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-ink-800 dark:text-slate-300')}>{c || 'All templates'}</button>)}
          </div>
          {!catalog ? <Loading /> : (
            <div className="grid max-h-[46vh] grid-cols-3 gap-3 overflow-y-auto scroll-thin">
              {catalog.templates.filter((t) => !cat || t.cat === cat).map((t) => (
                <button key={t.key} disabled={busy} onClick={() => make({ template: t.key })} className="rounded-xl border border-slate-200 p-3 text-left hover:border-brand-400 hover:bg-brand-50/40 dark:border-ink-800 dark:hover:bg-ink-800">
                  <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-brand-700">{t.cat}</div>
                  <div className="text-sm font-semibold">{t.title}</div>
                  <div className="mt-0.5 text-xs text-slate-500">{t.about}</div>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </Modal>
  )
}
