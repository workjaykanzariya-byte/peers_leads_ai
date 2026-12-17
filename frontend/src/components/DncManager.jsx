import { useEffect, useState } from 'react'
import { Ban, Plus, Trash2, Search } from 'lucide-react'
import { get, post, del, fmtDate } from '../lib/api'
import { Badge, Empty, Field, Loading, Modal, cx, useAction } from './ui'

const TYPES = [
  ['linkedin_url', 'LinkedIn profile', 'https://www.linkedin.com/in/someone'],
  ['email', 'Email', 'name@company.com'],
  ['domain', 'Email domain', 'competitor.com'],
  ['company', 'Company name', 'Acme Ltd'],
  ['keyword', 'Keyword in headline', 'recruiter'],
]

/** Do-not-contact list: anyone matching is skipped by every campaign. */
export default function DncManager() {
  const [rows, setRows] = useState(null)
  const [type, setType] = useState('')
  const [search, setSearch] = useState('')
  const [add, setAdd] = useState(null)
  const [run, busy] = useAction()
  const load = async () => setRows(await get('/dnc'))
  useEffect(() => { load() }, [])
  const list = (rows || []).filter((r) => (!type || r.type === type) && (!search || r.value.toLowerCase().includes(search.toLowerCase())))

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input className="input pl-9" placeholder="Search the list" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <select className="input w-48" value={type} onChange={(e) => setType(e.target.value)}><option value="">All types</option>{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <button className="btn-primary" onClick={() => setAdd({ type: 'linkedin_url', values: '', reason: '' })}><Plus className="h-4 w-4" />Add to list</button>
      </div>
      <p className="mb-3 text-xs text-slate-500">Campaigns skip anyone who matches this list: no invites, messages or emails. Leads who say "not interested" or ask to stop are added automatically.</p>
      <div className="card overflow-hidden">
        {!rows ? <Loading /> : list.length === 0 ? <Empty icon={Ban} title="The list is empty" text="Add people, companies or domains you never want to contact." /> : (
          <table className="table">
            <thead><tr><th>Value</th><th>Type</th><th>Reason</th><th>Added</th><th /></tr></thead>
            <tbody>{list.map((r) => (
              <tr key={r.id}>
                <td className="max-w-md truncate font-medium">{r.value}</td>
                <td><Badge color="gray">{TYPES.find((t) => t[0] === r.type)?.[1] || r.type}</Badge></td>
                <td className="text-slate-500">{r.reason || '—'}</td>
                <td className="text-slate-500">{fmtDate(r.created_at)}</td>
                <td className="text-right"><button className="btn-ghost btn-sm text-red-600" onClick={async () => { await run(() => del(`/dnc/${r.id}`), 'Removed'); load() }}><Trash2 className="h-4 w-4" /></button></td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
      <Modal open={!!add} onClose={() => setAdd(null)} title="Add to do-not-contact list" footer={<button className="btn-primary" disabled={busy || !add?.values.trim()} onClick={async () => { await run(() => post('/dnc', add), (r) => `${r.added} added`); setAdd(null); load() }}>Add</button>}>
        {add && <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">{TYPES.map(([v, l]) => <button key={v} onClick={() => setAdd({ ...add, type: v })} className={cx('rounded-lg border px-3 py-1.5 text-xs font-semibold', add.type === v ? 'border-brand-500 bg-brand-50 text-brand-800 dark:bg-ink-800' : 'border-slate-200 dark:border-ink-800')}>{l}</button>)}</div>
          <Field label="Values" hint="One per line, or separated by commas."><textarea className="input min-h-32 font-mono text-xs" placeholder={TYPES.find((t) => t[0] === add.type)?.[2]} value={add.values} onChange={(e) => setAdd({ ...add, values: e.target.value })} /></Field>
          <Field label="Reason (optional)"><input className="input" placeholder="e.g. Existing client" value={add.reason} onChange={(e) => setAdd({ ...add, reason: e.target.value })} /></Field>
        </div>}
      </Modal>
    </div>
  )
}
