import { useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import { get, post, qs, fullName } from '../lib/api'
import { Avatar, Modal, cx, useAction } from './ui'

/** Put people on a pipeline board. With `ids` it adds those contacts; without, it lets you search and pick. */
export default function AddToPipelineModal({ open, onClose, ids, stageId: initialStage, onDone }) {
  const [boards, setBoards] = useState([])
  const [stageId, setStageId] = useState('')
  const [search, setSearch] = useState('')
  const [results, setResults] = useState([])
  const [picked, setPicked] = useState([])
  const [run, busy] = useAction()

  useEffect(() => {
    if (!open) return
    setPicked([]); setSearch('')
    get('/pipeline/boards').then((b) => { setBoards(b); setStageId(initialStage || b[0]?.stages?.[0]?.id || '') })
  }, [open])
  useEffect(() => {
    if (!open || ids) return
    const t = setTimeout(() => get(`/contacts${qs({ search, per_page: 30, sort: 'created_at', dir: 'desc' })}`).then((r) => setResults(r.data || [])), 250)
    return () => clearTimeout(t)
  }, [search, open])

  const chosen = ids || picked.map((c) => c.id)
  const toggle = (c) => setPicked((p) => (p.some((x) => x.id === c.id) ? p.filter((x) => x.id !== c.id) : [...p, c]))

  return (
    <Modal open={open} onClose={onClose} title="Add to pipeline" size="md"
      footer={<button className="btn-primary" disabled={busy || !stageId || !chosen.length} onClick={async () => {
        const r = await run(() => post('/pipeline/add', { contact_ids: chosen, pipeline_stage_id: Number(stageId) }), (x) => `${x.count} added to "${x.stage}"`)
        if (r) { onDone?.(); onClose() }
      }}>Add {chosen.length || ''} {chosen.length === 1 ? 'lead' : 'leads'}</button>}>
      <label className="label">Stage</label>
      <select className="input" value={stageId} onChange={(e) => setStageId(e.target.value)}>
        {boards.map((b) => <optgroup key={b.id} label={b.name}>{b.stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>)}
      </select>
      {ids ? <p className="mt-3 text-sm text-slate-500">{ids.length} selected {ids.length === 1 ? 'contact' : 'contacts'} will appear on the board in this stage.</p> : <>
        <div className="relative mt-4"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input className="input pl-9" autoFocus placeholder="Search your contacts by name, company…" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <div className="mt-2 max-h-72 space-y-1 overflow-y-auto scroll-thin">
          {results.map((c) => {
            const on = picked.some((x) => x.id === c.id)
            return (
              <button key={c.id} onClick={() => toggle(c)} className={cx('flex w-full items-center gap-2 rounded-lg p-2 text-left text-sm', on ? 'bg-brand-50 ring-1 ring-brand-300 dark:bg-brand-900/30' : 'hover:bg-slate-50 dark:hover:bg-ink-800')}>
                <input type="checkbox" readOnly checked={on} />
                <Avatar name={fullName(c)} src={c.avatar_url} />
                <span className="min-w-0"><span className="block truncate font-semibold">{fullName(c)}</span><span className="block truncate text-xs text-slate-500">{c.headline}</span></span>
              </button>
            )
          })}
          {!results.length && <p className="p-4 text-center text-sm text-slate-400">No contacts found.</p>}
        </div>
      </>}
    </Modal>
  )
}
