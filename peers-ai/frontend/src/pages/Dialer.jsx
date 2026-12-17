import { useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { PhoneOutgoing, Plus, Play, Pause, CheckCircle2, Trash2, ArrowLeft, Upload, Users, Info } from 'lucide-react'
import { del, get, post, put, fmtDateTime, upload } from '../lib/api'
import { Badge, Confirm, Empty, Field, Loading, Modal, PageHeader, Spinner, StatusBadge, Toggle, cx, useAction, useLoad } from '../components/ui'

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export default function Dialer() {
  const { id } = useParams()
  return id ? <CampaignView id={id} /> : <CampaignList />
}

function CampaignList() {
  const { data, loading, reload } = useLoad(() => get('/campaigns'), [])
  const [create, setCreate] = useState(false)
  const nav = useNavigate()
  if (loading) return <Loading />
  return (
    <div>
      <PageHeader icon={PhoneOutgoing} title="Dialer" subtitle="Call a list of contacts with an agent, inside the hours you choose." actions={<button className="btn-primary" onClick={() => setCreate(true)}><Plus className="h-4 w-4" />New campaign</button>} />
      <div className="card">
        {!data.length ? <Empty icon={PhoneOutgoing} title="No calling campaigns yet" text="Upload a list, pick an agent and a number, and the dialer calls them one by one." action={<button className="btn-primary" onClick={() => setCreate(true)}><Plus className="h-4 w-4" />New campaign</button>} /> : (
          <table className="table">
            <thead><tr><th>Campaign</th><th>Type</th><th>Agent</th><th>From</th><th>Progress</th><th>Status</th></tr></thead>
            <tbody>{data.map((c) => (
              <tr key={c.id} className="cursor-pointer" onClick={() => nav(`/dialer/${c.id}`)}>
                <td className="font-semibold">{c.name}</td>
                <td className="text-xs">{c.kind === 'auto' ? 'Adds new contacts automatically' : 'Fixed list'}</td>
                <td className="text-xs">{c.agent?.name || '—'}</td>
                <td className="text-xs">{c.phone_number?.number || '—'}</td>
                <td className="text-xs">{c.done_count}/{c.contacts_count} called{c.failed_count ? `, ${c.failed_count} failed` : ''}</td>
                <td><StatusBadge status={c.status} /></td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
      <CampaignModal open={create} onClose={() => setCreate(false)} onSaved={(c) => nav(`/dialer/${c.id}`)} />
    </div>
  )
}

function CampaignModal({ open, onClose, onSaved, campaign }) {
  const { data: agentsData } = useLoad(() => (open ? get('/agents') : Promise.resolve(null)), [open])
  const { data: phones } = useLoad(() => (open ? get('/phone-numbers') : Promise.resolve(null)), [open])
  const [f, setF] = useState(null)
  const [file, setFile] = useState(null)
  const [run, busy] = useAction()
  const fileRef = useRef(null)
  if (open && !f) setF(campaign ? { ...campaign } : { name: '', kind: 'standard', agent_id: '', phone_number_id: '', starts_at: '', settings: { window: { start: '10:00', end: '19:00', days: [1, 2, 3, 4, 5, 6] }, concurrency: 1, retries: 1, retry_gap_min: 60, rules: { tags: [] }, skip_dnc: true } })
  if (!open || !f) return null
  const s = f.settings
  const setSet = (patch) => setF({ ...f, settings: { ...s, ...patch } })
  const close = () => { setF(null); setFile(null); onClose() }
  const save = async () => {
    let ids = []
    if (file) { const fd = new FormData(); fd.append('file', file); ids = (await run(() => upload('/contacts/import', fd))).ids }
    const body = { name: f.name, kind: f.kind, agent_id: f.agent_id ? Number(f.agent_id) : null, phone_number_id: f.phone_number_id ? Number(f.phone_number_id) : null, starts_at: f.starts_at || null, settings: s, contact_ids: ids }
    const c = await run(() => (campaign ? put(`/campaigns/${campaign.id}`, body) : post('/campaigns', body)), 'Saved')
    close(); onSaved(c)
  }
  return (
    <Modal open onClose={close} size="lg" title={campaign ? 'Edit campaign' : 'New calling campaign'}
      footer={<><button className="btn-secondary" onClick={close}>Cancel</button><button className="btn-primary" disabled={busy || !f.name} onClick={save}>{busy && <Spinner />}Save</button></>}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          {[['standard', 'Fixed list', 'Call the contacts you upload.'], ['auto', 'Keep adding', 'New contacts with the chosen tags join automatically.']].map(([v, t, d]) => (
            <button key={v} onClick={() => setF({ ...f, kind: v })} className={cx('rounded-xl border p-3 text-left', f.kind === v ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30' : 'border-slate-200 dark:border-ink-800')}><div className="text-sm font-semibold">{t}</div><div className="text-xs text-slate-500">{d}</div></button>
          ))}
        </div>
        <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="December membership follow-up" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Agent"><select className="input" value={f.agent_id || ''} onChange={(e) => setF({ ...f, agent_id: e.target.value })}><option value="">Choose</option>{(agentsData?.agents || []).filter((a) => a.channel === 'voice').map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
          <Field label="Call from"><select className="input" value={f.phone_number_id || ''} onChange={(e) => setF({ ...f, phone_number_id: e.target.value })}><option value="">Choose</option>{(phones || []).map((p) => <option key={p.id} value={p.id}>{p.number}{p.nickname ? ` (${p.nickname})` : ''}</option>)}</select></Field>
        </div>
        {f.kind === 'standard' ? (
          <Field label="Contacts" hint="CSV with a phone column. Other columns (first_name, company, …) become variables for the agent.">
            <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={(e) => setFile(e.target.files[0])} />
            <button className="btn-secondary" onClick={() => fileRef.current.click()}><Upload className="h-4 w-4" />{file ? file.name : 'Upload CSV'}</button>
          </Field>
        ) : (
          <Field label="Contact tags to include" hint="Comma separated"><input className="input" defaultValue={(s.rules?.tags || []).join(', ')} onBlur={(e) => setSet({ rules: { tags: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) } })} placeholder="website-lead, event" /></Field>
        )}
        <div className="grid grid-cols-3 gap-3">
          <Field label="Start"><input type="datetime-local" className="input" value={f.starts_at || ''} onChange={(e) => setF({ ...f, starts_at: e.target.value })} /></Field>
          <Field label="Call from (time)"><input type="time" className="input" value={s.window.start} onChange={(e) => setSet({ window: { ...s.window, start: e.target.value } })} /></Field>
          <Field label="Until"><input type="time" className="input" value={s.window.end} onChange={(e) => setSet({ window: { ...s.window, end: e.target.value } })} /></Field>
        </div>
        <div className="flex flex-wrap gap-1.5">{DAYS.map((d, i) => { const n = i + 1; const on = s.window.days.includes(n); return <button key={d} onClick={() => setSet({ window: { ...s.window, days: on ? s.window.days.filter((x) => x !== n) : [...s.window.days, n] } })} className={cx('rounded-lg px-3 py-1 text-xs font-semibold', on ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-600 dark:bg-ink-800')}>{d}</button> })}</div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Calls at the same time"><input type="number" min="1" max="20" className="input" value={s.concurrency} onChange={(e) => setSet({ concurrency: Number(e.target.value) })} /></Field>
          <Field label="Retries if no answer"><input type="number" min="0" max="5" className="input" value={s.retries} onChange={(e) => setSet({ retries: Number(e.target.value) })} /></Field>
          <Field label="Wait between retries (min)"><input type="number" min="5" className="input" value={s.retry_gap_min} onChange={(e) => setSet({ retry_gap_min: Number(e.target.value) })} /></Field>
        </div>
        <Toggle checked={s.skip_dnc} onChange={(v) => setSet({ skip_dnc: v })} label="Skip contacts marked do not call" />
      </div>
    </Modal>
  )
}

function CampaignView({ id }) {
  const { data: c, loading, setData, reload } = useLoad(() => get(`/campaigns/${id}`), [id])
  const [edit, setEdit] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [run, busy] = useAction()
  const nav = useNavigate()
  if (loading || !c) return <Loading />
  const status = (s) => run(() => post(`/campaigns/${id}/status`, { status: s }), 'Updated').then(setData)
  return (
    <div>
      <button className="btn-ghost btn-sm mb-2" onClick={() => nav('/dialer')}><ArrowLeft className="h-4 w-4" />All campaigns</button>
      <PageHeader icon={PhoneOutgoing} title={c.name} subtitle={`${c.agent?.name || 'No agent'} · from ${c.phone_number?.number || 'no number'} · ${c.settings.window.start} to ${c.settings.window.end}`} actions={<>
        <StatusBadge status={c.status} />
        {c.status !== 'running' && <button className="btn-primary" disabled={busy} onClick={() => status('running')}><Play className="h-4 w-4" />Start</button>}
        {c.status === 'running' && <button className="btn-secondary" disabled={busy} onClick={() => status('paused')}><Pause className="h-4 w-4" />Pause</button>}
        {c.status !== 'completed' && <button className="btn-secondary" disabled={busy} onClick={() => status('completed')}><CheckCircle2 className="h-4 w-4" />Finish</button>}
        <button className="btn-secondary" onClick={() => setEdit(true)}>Edit</button>
        <button className="btn-ghost" title="Delete" onClick={() => setConfirm(true)}><Trash2 className="h-4 w-4" /></button>
      </>} />
      <div className="mb-4 flex items-start gap-2 rounded-xl bg-sky-50 p-3 text-sm text-sky-800 dark:bg-sky-900/20 dark:text-sky-200"><Info className="mt-0.5 h-4 w-4 shrink-0" />The dialer only places calls while the campaign is running, inside its hours, and once the voice service is connected (Settings, Calling).</div>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        {['queued', 'calling', 'done', 'failed', 'skipped'].map((k) => <div key={k} className="card p-3"><div className="text-xl font-bold">{c.stats?.[k] || 0}</div><div className="text-xs capitalize text-slate-500">{k}</div></div>)}
      </div>
      <div className="card">
        {!c.rows.length ? <Empty icon={Users} title="No contacts in this campaign" action={<button className="btn-primary" onClick={() => setEdit(true)}>Add contacts</button>} /> : (
          <table className="table">
            <thead><tr><th>Contact</th><th>Phone</th><th>Status</th><th>Tries</th><th>Last try</th><th /></tr></thead>
            <tbody>{c.rows.map((r) => (
              <tr key={r.id}>
                <td>{[r.contact?.first_name, r.contact?.last_name].filter(Boolean).join(' ') || '—'}{r.contact?.do_not_call && <Badge color="red" className="ml-1">Do not call</Badge>}</td>
                <td className="text-xs">{r.contact?.phone}</td>
                <td><StatusBadge status={r.status} /></td>
                <td className="text-xs">{r.attempts || 0}</td>
                <td className="text-xs">{r.attempts ? fmtDateTime(r.updated_at) : (r.next_attempt_at ? `next ${fmtDateTime(r.next_attempt_at)}` : "—")}</td>
                <td><button className="btn-ghost btn-sm" title="Remove" onClick={() => run(() => del(`/campaigns/${id}/contacts/${r.id}`)).then(setData)}><Trash2 className="h-3.5 w-3.5" /></button></td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
      <CampaignModal open={edit} campaign={c} onClose={() => setEdit(false)} onSaved={() => reload()} />
      <Confirm open={confirm} danger title="Delete campaign?" text="Its call history stays in Call history." confirmLabel="Delete" onClose={() => setConfirm(false)} onConfirm={() => run(() => del(`/campaigns/${id}`), 'Deleted').then(() => nav('/dialer'))} />
    </div>
  )
}
