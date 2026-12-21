import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Users, Plus, Upload, Download, Search, Trash2, PhoneOff, ClipboardPaste, ListPlus, ListMinus, Tag, PhoneOutgoing, X, ExternalLink, HelpCircle } from 'lucide-react'
import { del, download, fmtDateTime, fmtDuration, get, post, put, qs, timeAgo, upload } from '../lib/api'
import { Drawer, Empty, Field, Loading, Menu, MenuItem, Modal, PageHeader, Pagination, Spinner, Toggle, cx, useAction, useLoad } from '../components/ui'
import LeadBadge from '../components/LeadBadge'
import ImportLeads from '../components/ImportLeads'
import { APP, LEAD, LEAD_KEYS } from '../lib/leads'

const name = (c) => [c?.first_name, c?.last_name].filter(Boolean).join(' ')

// The boxes at the top: press one to see only those people.
const BOXES = [['', 'Everyone'], ['interested', 'Interested'], ['call_back', 'Call back later'], ['not_interested', 'Not interested'], ['do_not_call', 'Do not call'], ['no_answer', 'No answer'], ['new', 'Not called yet']]

export default function Leads() {
  return <LeadTable />
}

/** The people table. Used on the Leads page and inside one list (listId). */
export function LeadTable({ listId, compact }) {
  const [f, setF] = useState({ search: '', status: '', list_id: listId || '', campaign_id: '', app_status: '', sort: 'added', page: 1 })
  const { data, loading, reload } = useLoad(() => get('/contacts' + qs({ ...f, per_page: 50 })), [JSON.stringify(f)])
  const { data: sum, reload: reloadSum } = useLoad(() => get('/contacts/summary'), [])
  const { data: lists, reload: reloadLists } = useLoad(() => get('/lists'), [])
  const { data: camps } = useLoad(() => get('/campaigns?kind=phone_link'), [])
  const [sel, setSel] = useState({})
  const [all, setAll] = useState(false)
  const [open, setOpen] = useState(null)
  const [paste, setPaste] = useState(false) // false, 'paste' or 'file'
  const [newList, setNewList] = useState(false)
  const [run, busy] = useAction()
  const nav = useNavigate()
  const rows = data?.data || []
  const ids = Object.keys(sel).filter((k) => sel[k]).map(Number)
  const count = all ? data?.total || 0 : ids.length
  const set = (patch) => { setF({ ...f, ...patch, page: 1 }); setSel({}); setAll(false) }
  const refresh = () => { reload(); reloadSum(); reloadLists(); setSel({}); setAll(false) }
  const filters = { search: f.search, status: f.status, list_id: f.list_id, campaign_id: f.campaign_id, app_status: f.app_status }
  const bulk = (action, value, msg) => run(() => post('/contacts/bulk', { action, value, ...(all ? { all: true, filters } : { ids }) }), msg).then(refresh)

  // Start a campaign for the chosen people (or all matching the filters).
  const callThese = async () => {
    let chosen = ids
    if (all) chosen = (await get('/contacts' + qs({ ...filters, per_page: 200 }))).data.map((c) => c.id) // first 200 of the filter; for more, make a list
    nav('/campaigns/new', { state: { contact_ids: chosen, label: `${chosen.length} chosen leads` } })
  }

  return (
    <div>
      {!compact && (
        <PageHeader icon={Users} title="Leads" subtitle="Everyone you called or will call, with what they told you. Press a box to see only those people." actions={<>
          <button className="btn-secondary" onClick={() => setPaste('paste')}><ClipboardPaste className="h-4 w-4" />Paste numbers</button>
          <button className="btn-secondary" onClick={() => setPaste('file')} title="Add people from a CSV file. You see which rows are valid before anything is added."><Upload className="h-4 w-4" />Import CSV</button>
          <button className="btn-secondary" onClick={() => download('/contacts/export' + qs(filters), 'peers-ai-leads.csv')}><Download className="h-4 w-4" />Download</button>
          <button className="btn-primary" onClick={() => setOpen({ status: 'new', list_ids: f.list_id ? [Number(f.list_id)] : [] })}><Plus className="h-4 w-4" />Add lead</button>
        </>} />
      )}
      {compact && (
        <div className="mb-3 flex flex-wrap justify-end gap-2">
          <button className="btn-secondary" onClick={() => setPaste('paste')}><ClipboardPaste className="h-4 w-4" />Paste numbers</button>
          <button className="btn-secondary" onClick={() => setPaste('file')}><Upload className="h-4 w-4" />Import CSV</button>
          <button className="btn-secondary" onClick={() => download('/contacts/export' + qs(filters), 'list.csv')}><Download className="h-4 w-4" />Download</button>
        </div>
      )}

      {!compact && sum && (
        <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
          {BOXES.map(([k, l]) => (
            <button key={k} onClick={() => set({ status: k })} title={LEAD[k]?.help || 'All leads'}
              className={cx('card p-3 text-left transition hover:ring-2 hover:ring-brand-300', f.status === k && 'ring-2 ring-brand-500')}>
              <div className="text-2xl font-bold tabular-nums">{k ? sum.statuses?.[k] || 0 : sum.total}</div>
              <div className="text-xs font-medium text-slate-500">{l}</div>
            </button>
          ))}
        </div>
      )}

      <div className="card">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3 dark:border-ink-800">
          <div className="relative w-60"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input className="input pl-9" placeholder="Name, phone or need" value={f.search} onChange={(e) => set({ search: e.target.value })} /></div>
          <select className="input w-44" value={f.status} onChange={(e) => set({ status: e.target.value })}><option value="">Any result</option>{LEAD_KEYS.map((k) => <option key={k} value={k}>{LEAD[k].label}</option>)}</select>
          {!listId && <select className="input w-44" value={f.list_id} onChange={(e) => set({ list_id: e.target.value })}><option value="">Any list</option>{(lists || []).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>}
          <select className="input w-48" value={f.campaign_id} onChange={(e) => set({ campaign_id: e.target.value })}><option value="">Any campaign</option>{(camps || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <select className="input w-44" value={f.app_status} onChange={(e) => set({ app_status: e.target.value })}><option value="">App: any</option>{Object.entries(APP).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <select className="input w-40" value={f.sort} onChange={(e) => set({ sort: e.target.value })}><option value="added">Newest first</option><option value="last_called">Last called first</option><option value="name">By name</option></select>
          {(f.search || f.status || (!listId && f.list_id) || f.campaign_id || f.app_status) && <button className="btn-ghost btn-sm" onClick={() => set({ search: '', status: '', list_id: listId || '', campaign_id: '', app_status: '' })}><X className="h-3.5 w-3.5" />Clear</button>}
        </div>

        {count > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-brand-100 bg-brand-50 px-3 py-2 text-sm dark:border-ink-800 dark:bg-brand-900/20">
            <span className="font-semibold">{count} chosen</span>
            {!all && data?.total > rows.length && ids.length === rows.length && <button className="btn-ghost btn-sm" onClick={() => setAll(true)}>Choose all {data.total} that match</button>}
            <span className="flex-1" />
            <button className="btn-primary btn-sm" onClick={callThese}><PhoneOutgoing className="h-3.5 w-3.5" />Call them in a campaign</button>
            <Menu trigger={<button className="btn-secondary btn-sm"><Tag className="h-3.5 w-3.5" />Set result</button>}>
              {LEAD_KEYS.map((k) => <MenuItem key={k} onClick={() => bulk('status', k, `${count} leads updated`)}>{LEAD[k].label}</MenuItem>)}
            </Menu>
            <Menu trigger={<button className="btn-secondary btn-sm"><ListPlus className="h-3.5 w-3.5" />Add to list</button>}>
              {(lists || []).map((l) => <MenuItem key={l.id} onClick={() => bulk('add_to_list', l.id, `Added to ${l.name}`)}>{l.name}</MenuItem>)}
              <MenuItem icon={Plus} onClick={() => setNewList(true)}>New list…</MenuItem>
            </Menu>
            {f.list_id && <button className="btn-secondary btn-sm" onClick={() => bulk('remove_from_list', f.list_id, 'Taken off this list')}><ListMinus className="h-3.5 w-3.5" />Take off this list</button>}
            <button className="btn-ghost btn-sm text-rose-600" onClick={() => confirm(`Delete ${count} leads and their details? Their calls stay in Call history.`) && bulk('delete', null, 'Deleted')}><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        )}

        {loading ? <Loading /> : !rows.length ? (
          <Empty icon={Users} title={f.status || f.search || f.campaign_id || f.app_status ? 'Nobody matches' : 'No leads yet'}
            text={f.status || f.search ? 'Try another box or clear the filters.' : 'Paste numbers, import a CSV file, or add people one by one. People you call from Phone Link are added here by themselves.'}
            action={!f.status && !f.search && <div className="flex gap-2"><button className="btn-primary" onClick={() => setPaste('paste')}><ClipboardPaste className="h-4 w-4" />Paste numbers</button><button className="btn-secondary" onClick={() => setPaste('file')}><Upload className="h-4 w-4" />Import CSV</button><a className="btn-ghost" href="/peers-ai-leads-sample.csv" download><Download className="h-4 w-4" />Sample CSV</a></div>} />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="table">
                <thead><tr>
                  <th className="w-8"><input type="checkbox" checked={rows.length > 0 && rows.every((c) => sel[c.id])} onChange={(e) => { setAll(false); setSel(e.target.checked ? Object.fromEntries(rows.map((c) => [c.id, true])) : {}) }} /></th>
                  <th>Name</th><th>Phone</th><th>Result</th><th>What they need</th><th>App</th><th>Best time</th><th>Lists</th><th>Last call</th>
                </tr></thead>
                <tbody>{rows.map((c) => (
                  <tr key={c.id} className="cursor-pointer" onClick={() => get(`/contacts/${c.id}`).then(setOpen)}>
                    <td onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={!!sel[c.id]} onChange={(e) => { setAll(false); setSel({ ...sel, [c.id]: e.target.checked }) }} /></td>
                    <td className="font-medium">{name(c) || <span className="text-slate-400">No name</span>}</td>
                    <td className="font-mono text-xs">{c.phone}</td>
                    <td><LeadBadge status={c.status} /></td>
                    <td className="max-w-48 truncate text-xs" title={c.need || ''}>{c.need || '—'}</td>
                    <td className="text-xs">{APP[c.app_status] || '—'}</td>
                    <td className="max-w-32 truncate text-xs">{c.best_time || '—'}</td>
                    <td className="max-w-40 truncate text-xs">{(c.lists || []).map((l) => l.name).join(', ') || '—'}</td>
                    <td className="whitespace-nowrap text-xs text-slate-500">{c.last_called_at ? timeAgo(c.last_called_at) : 'Never'}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <Pagination meta={data} onPage={(p) => { setF({ ...f, page: p }); setSel({}); setAll(false) }} />
          </>
        )}
      </div>

      <LeadDrawer c={open} lists={lists || []} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); refresh() }} />
      {paste && <ImportLeads open key={paste} mode={paste} lists={lists || []} listId={f.list_id} onClose={() => setPaste(false)} onDone={() => { setPaste(false); refresh() }} />}
      <NewListModal open={newList} onClose={() => setNewList(false)} onSaved={(l) => { setNewList(false); bulk('add_to_list', l.id, `Added to ${l.name}`) }} />
    </div>
  )
}

export function NewListModal({ open, onClose, onSaved }) {
  const [f, setF] = useState({ name: '', description: '' })
  const [run, busy] = useAction()
  if (!open) return null
  return (
    <Modal open onClose={onClose} title="New list" footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !f.name} onClick={() => run(() => post('/lists', f), 'List made').then((l) => { setF({ name: '', description: '' }); onSaved(l) })}>{busy && <Spinner />}Make list</button></>}>
      <div className="space-y-3">
        <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Surat textile owners" autoFocus /></Field>
        <Field label="About this list (optional)"><input className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="From the Surat event on 14 December" /></Field>
      </div>
    </Modal>
  )
}

/** One lead: details you can change, and every call with them. */
function LeadDrawer({ c, lists, onClose, onSaved }) {
  const [f, setF] = useState(null)
  const [run, busy] = useAction()
  if (c && (!f || f._for !== c)) setF({ ...c, list_ids: c.list_ids || (c.lists || []).map((l) => l.id), _for: c })
  if (!c || !f) return null
  const close = () => { setF(null); onClose() }
  const body = { phone: f.phone, first_name: f.first_name, last_name: f.last_name, email: f.email || null, status: f.status || 'new', need: f.need || null, best_time: f.best_time || null, notes: f.notes || null, memory: f.memory, list_ids: f.list_ids, do_not_call: f.status === 'do_not_call' }
  const save = () => run(() => (c.id ? put(`/contacts/${c.id}`, body) : post('/contacts', body)), 'Saved').then(() => { setF(null); onSaved() })
  const toggleList = (id) => setF({ ...f, list_ids: f.list_ids.includes(id) ? f.list_ids.filter((x) => x !== id) : [...f.list_ids, id] })
  return (
    <Drawer open onClose={close} title={c.id ? (name(c) || c.phone) : 'Add lead'}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="First name"><input className="input" value={f.first_name || ''} onChange={(e) => setF({ ...f, first_name: e.target.value })} /></Field>
        <Field label="Last name"><input className="input" value={f.last_name || ''} onChange={(e) => setF({ ...f, last_name: e.target.value })} /></Field>
        <Field label="Phone"><input className="input" value={f.phone || ''} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="98765 43210" /></Field>
        <Field label="Email"><input className="input" value={f.email || ''} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Result" className="col-span-2" hint={LEAD[f.status || 'new']?.help}>
          <div className="flex flex-wrap gap-1.5">{LEAD_KEYS.map((k) => (
            <button key={k} onClick={() => setF({ ...f, status: k })} className={cx('rounded-lg border px-2.5 py-1 text-xs font-semibold', (f.status || 'new') === k ? 'border-brand-500 bg-brand-50 text-brand-800 dark:bg-brand-900/30 dark:text-brand-200' : 'border-slate-200 text-slate-600 dark:border-ink-800 dark:text-slate-300')}>{LEAD[k].label}</button>
          ))}</div>
        </Field>
        <Field label="What they need"><input className="input" value={f.need || ''} onChange={(e) => setF({ ...f, need: e.target.value })} placeholder="Investors" /></Field>
        <Field label="Best time to call"><input className="input" value={f.best_time || ''} onChange={(e) => setF({ ...f, best_time: e.target.value })} placeholder="Tomorrow morning" /></Field>
        <Field label="Your notes" className="col-span-2"><textarea className="input" rows={3} value={f.notes || ''} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Anything your team should know" /></Field>
        <Field label="Lists" className="col-span-2">
          {!lists.length ? <span className="text-xs text-slate-500">No lists yet. Make one on the Lists page.</span> : (
            <div className="flex flex-wrap gap-1.5">{lists.map((l) => <button key={l.id} onClick={() => toggleList(l.id)} className={cx('rounded-lg border px-2.5 py-1 text-xs', f.list_ids.includes(l.id) ? 'border-brand-500 bg-brand-50 font-semibold text-brand-800 dark:bg-brand-900/30 dark:text-brand-200' : 'border-slate-200 text-slate-600 dark:border-ink-800 dark:text-slate-300')}>{l.name}</button>)}</div>
          )}
        </Field>
        {c.id && <Field label="What the agent remembers" className="col-span-2" hint="Written by the AI after each call, and used in the next call. You can change it."><textarea className="input" rows={3} value={f.memory || ''} onChange={(e) => setF({ ...f, memory: e.target.value })} /></Field>}
      </div>
      <div className="mt-4 flex gap-2">
        <button className="btn-primary" disabled={busy} onClick={save}>{busy && <Spinner />}Save</button>
        {c.id && <button className="btn-ghost text-rose-600" onClick={() => confirm('Delete this lead? Their calls stay in Call history.') && run(() => del(`/contacts/${c.id}`), 'Deleted').then(() => { setF(null); onSaved() })}><Trash2 className="h-4 w-4" />Delete</button>}
      </div>
      {f.status === 'do_not_call' && <p className="mt-3 flex items-center gap-1 text-xs text-rose-600"><PhoneOff className="h-3.5 w-3.5" />Campaigns and Phone Link will not call this person.</p>}
      {c.calls?.length > 0 && (
        <div className="mt-6">
          <div className="mb-2 font-semibold">Calls ({c.calls.length})</div>
          {c.calls.map((x) => (
            <a key={x.id} href={`/calls?open=${x.uid}`} className="mb-2 block rounded-xl border border-slate-200 p-3 text-xs hover:border-brand-300 dark:border-ink-800">
              <div className="mb-1 flex flex-wrap items-center gap-2 text-slate-500">
                <span>{fmtDateTime(x.created_at)}</span><span>· {x.agent?.name || 'Agent'}</span>{x.campaign && <span>· {x.campaign.name}</span>}{x.duration_ms > 0 && <span>· {fmtDuration(x.duration_ms)}</span>}
                <span className="flex-1" /><LeadBadge status={x.analysis?.custom?.lead_status || (x.duration_ms ? null : 'no_answer')} /><ExternalLink className="h-3 w-3" />
              </div>
              <div className="text-slate-700 dark:text-slate-200">{x.analysis?.summary || (x.duration_ms ? 'No notes yet.' : 'Not answered.')}</div>
            </a>
          ))}
        </div>
      )}
      {!c.id && <p className="mt-4 flex items-start gap-1 text-xs text-slate-500"><HelpCircle className="mt-0.5 h-3.5 w-3.5" />You do not need to add people before calling them: anyone you call from Phone Link or a campaign is added here by itself.</p>}
    </Drawer>
  )
}
