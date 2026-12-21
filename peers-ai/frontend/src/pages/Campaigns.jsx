import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { Megaphone, Plus, ArrowLeft, Play, Pause, Trash2, Download, ListPlus, RotateCcw, Pencil, Info, Smartphone, ExternalLink, Users, CheckCircle2 } from 'lucide-react'
import { del, download, fmtDateTime, fmtDuration, get, post, put } from '../lib/api'
import { Badge, Empty, Field, Loading, Modal, PageHeader, Spinner, StatusBadge, Toggle, cx, useAction, useLoad } from '../components/ui'
import LeadBadge from '../components/LeadBadge'
import { APP, LEAD, resultInfo } from '../lib/leads'

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const STATUS_NAME = { draft: 'Not started', running: 'Calling', paused: 'Paused', completed: 'Finished', scheduled: 'Scheduled' }

export default function Campaigns() {
  const { id } = useParams()
  if (id === 'new') return <CampaignForm />
  return id ? <Report id={id} /> : <AllCampaigns />
}

function AllCampaigns() {
  const { data, loading } = useLoad(() => get('/campaigns?kind=phone_link'), [])
  const nav = useNavigate()
  if (loading) return <Loading />
  return (
    <div>
      <PageHeader icon={Megaphone} title="Campaigns" subtitle="Call a group of people with one agent, one by one, and see what each person said." actions={<button className="btn-primary" onClick={() => nav('/campaigns/new')}><Plus className="h-4 w-4" />New campaign</button>} />
      <HowItWorks />
      <div className="card">
        {!data?.length ? <Empty icon={Megaphone} title="No campaigns yet" text="A campaign calls everyone in your lists or numbers, and keeps a report of who is interested, who wants a call back and who said no." action={<button className="btn-primary" onClick={() => nav('/campaigns/new')}><Plus className="h-4 w-4" />New campaign</button>} /> : (
          <table className="table">
            <thead><tr><th>Campaign</th><th>Agent</th><th>Progress</th><th>Interested</th><th>Status</th><th>Made</th></tr></thead>
            <tbody>{data.map((c) => {
              const called = c.contacts_count - c.waiting_count
              return (
                <tr key={c.id} className="cursor-pointer" onClick={() => nav(`/campaigns/${c.id}`)}>
                  <td className="font-semibold">{c.name}</td>
                  <td className="text-xs">{c.agent?.name || '—'}</td>
                  <td><div className="flex items-center gap-2"><div className="h-2 w-28 overflow-hidden rounded-full bg-slate-100 dark:bg-ink-800"><div className="h-full bg-brand-500" style={{ width: `${c.contacts_count ? (called / c.contacts_count) * 100 : 0}%` }} /></div><span className="text-xs tabular-nums text-slate-500">{called} of {c.contacts_count}</span></div></td>
                  <td className="tabular-nums font-semibold text-emerald-700 dark:text-emerald-300">{c.interested_count}</td>
                  <td><Badge color={{ running: 'green', paused: 'amber', completed: 'blue' }[c.status] || 'gray'}>{STATUS_NAME[c.status] || c.status}</Badge></td>
                  <td className="text-xs text-slate-500">{fmtDateTime(c.created_at)}</td>
                </tr>
              )
            })}</tbody>
          </table>
        )}
      </div>
    </div>
  )
}

function HowItWorks() {
  return (
    <div className="mb-4 grid gap-2 md:grid-cols-3">
      {[['1', 'Make a campaign', 'Give it a name, pick the agent, and choose who to call: a list, or numbers you paste.'],
        ['2', 'Press Start calling', 'The Phone Link page opens and calls everyone one by one from your mobile. Keep that page open.'],
        ['3', 'Read the report', 'See who is interested, who wants a call back, and who said no. Make a new list from any group and call them again.']].map(([n, t, d]) => (
        <div key={n} className="card flex gap-3 p-3"><div className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-100 text-sm font-bold text-brand-800 dark:bg-brand-900/40 dark:text-brand-200">{n}</div><div><div className="text-sm font-semibold">{t}</div><div className="text-xs text-slate-500">{d}</div></div></div>
      ))}
    </div>
  )
}

const BLANK = { name: '', agent_id: '', description: '', list_ids: [], numbers: '', settings: { window: { start: '10:00', end: '19:00', days: [1, 2, 3, 4, 5, 6] }, retries: 1, retry_gap_min: 60, gap_sec: 10, skip_dnc: true, skip_statuses: ['do_not_call', 'wrong_number'] } }

function Step({ n, title, children }) {
  return <div className="card p-4"><div className="mb-3 flex items-center gap-2"><div className="grid h-7 w-7 place-items-center rounded-full bg-brand-100 text-sm font-bold text-brand-800 dark:bg-brand-900/40 dark:text-brand-200">{n}</div><div className="font-semibold">{title}</div></div>{children}</div>
}

/** New campaign, or edit one (campaign given). */
function CampaignForm({ campaign, onDone }) {
  const loc = useLocation()
  const pre = loc.state || {}
  const { data: agentsData } = useLoad(() => get('/agents'), [])
  const { data: lists } = useLoad(() => get('/lists'), [])
  const [f, setF] = useState(() => campaign ? { name: campaign.name, agent_id: campaign.agent_id || '', description: campaign.settings?.description || '', list_ids: [], numbers: '', settings: { ...BLANK.settings, ...campaign.settings } } : { ...BLANK, list_ids: pre.list_ids || [] })
  const [who, setWho] = useState(pre.contact_ids ? 'chosen' : 'lists')
  const [run, busy] = useAction()
  const nav = useNavigate()
  const agents = (agentsData?.agents || []).filter((a) => a.channel === 'voice')
  useEffect(() => { if (!f.agent_id && agents.length) setF((x) => ({ ...x, agent_id: String((agents.find((a) => /genie/i.test(a.name)) || agents[0]).id) })) }, [agents.length]) // eslint-disable-line react-hooks/exhaustive-deps
  const s = f.settings
  const setSet = (patch) => setF({ ...f, settings: { ...s, ...patch } })
  const pasted = f.numbers.split(/\r?\n/).filter((l) => /\d[\d\s-]{8,}\d/.test(l)).length
  const inLists = (lists || []).filter((l) => f.list_ids.includes(l.id)).reduce((n, l) => n + l.contacts_count, 0)
  const people = (who === 'lists' ? inLists : who === 'paste' ? pasted : (pre.contact_ids || []).length)
  const skip = (k, on) => setSet({ skip_statuses: on ? [...new Set([...(s.skip_statuses || []), k])] : (s.skip_statuses || []).filter((x) => x !== k) })
  const save = async () => {
    const body = { name: f.name, kind: 'phone_link', agent_id: Number(f.agent_id), description: f.description, settings: s,
      ...(who === 'lists' ? { list_ids: f.list_ids } : who === 'paste' ? { numbers: f.numbers } : { contact_ids: pre.contact_ids }) }
    const c = await run(() => (campaign ? put(`/campaigns/${campaign.id}`, body) : post('/campaigns', body)), campaign ? 'Saved' : 'Campaign made')
    campaign ? onDone() : nav(`/campaigns/${c.id}`, { replace: true })
  }
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {!campaign && <><button className="btn-ghost btn-sm" onClick={() => nav('/campaigns')}><ArrowLeft className="h-4 w-4" />All campaigns</button>
        <PageHeader icon={Megaphone} title="New campaign" subtitle="Three short steps. You can change everything later." /></>}
      <Step n="1" title="Name and agent">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Campaign name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Ahmedabad event follow-up" autoFocus /></Field>
          <Field label="Agent who talks" hint="The agent's script decides what is said. Use another agent for another script."><select className="input" value={f.agent_id} onChange={(e) => setF({ ...f, agent_id: e.target.value })}>{agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
          <Field label="Note for your team (optional)" className="sm:col-span-2"><input className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Second call to people who were interested" /></Field>
        </div>
      </Step>
      <Step n="2" title={campaign ? 'Add more people (optional)' : 'Who to call'}>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {[['lists', 'From my lists'], ['paste', 'Paste numbers'], ...(pre.contact_ids ? [['chosen', pre.label || 'Chosen leads']] : [])].map(([k, l]) => (
            <button key={k} onClick={() => setWho(k)} className={cx('rounded-lg px-3 py-1.5 text-sm font-semibold', who === k ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-600 dark:bg-ink-800 dark:text-slate-300')}>{l}</button>
          ))}
        </div>
        {who === 'lists' && (!lists?.length ? <p className="text-sm text-slate-500">No lists yet. Choose "Paste numbers", or make a list on the Lists page first.</p> : (
          <div className="grid gap-1.5 sm:grid-cols-2">{lists.map((l) => (
            <label key={l.id} className={cx('flex cursor-pointer items-center gap-2 rounded-xl border p-2.5 text-sm', f.list_ids.includes(l.id) ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/20' : 'border-slate-200 dark:border-ink-800')}>
              <input type="checkbox" checked={f.list_ids.includes(l.id)} onChange={(e) => setF({ ...f, list_ids: e.target.checked ? [...f.list_ids, l.id] : f.list_ids.filter((x) => x !== l.id) })} />
              <span className="flex-1 font-medium">{l.name}</span><span className="text-xs text-slate-500">{l.contacts_count} people</span>
            </label>
          ))}</div>
        ))}
        {who === 'paste' && <Field hint="One person per line: a name and a number, or only a number. 10-digit numbers get +91. New numbers are added to Leads."><textarea className="input min-h-36 font-mono text-xs" value={f.numbers} onChange={(e) => setF({ ...f, numbers: e.target.value })} placeholder={'Rahul Shah, 98765 43210\n9123456789'} /></Field>}
        {who === 'chosen' && <p className="text-sm">{(pre.contact_ids || []).length} people you chose on the Leads page.</p>}
        <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm dark:bg-ink-800/50">
          <div className="mb-1.5 font-medium">Do not call people who…</div>
          <div className="grid gap-1 sm:grid-cols-2">
            <Toggle checked disabled label="asked us not to call (always skipped)" />
            {[['wrong_number', 'are a wrong number'], ['interested', 'are already interested'], ['not_interested', 'already said no']].map(([k, l]) => <Toggle key={k} checked={(s.skip_statuses || []).includes(k)} onChange={(v) => skip(k, v)} label={l} />)}
          </div>
        </div>
      </Step>
      <Step n="3" title="When to call">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="From"><input type="time" className="input" value={s.window.start} onChange={(e) => setSet({ window: { ...s.window, start: e.target.value } })} /></Field>
          <Field label="Until"><input type="time" className="input" value={s.window.end} onChange={(e) => setSet({ window: { ...s.window, end: e.target.value } })} /></Field>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">{DAYS.map((d, i) => { const n = i + 1; const on = s.window.days.includes(n); return <button key={d} onClick={() => setSet({ window: { ...s.window, days: on ? s.window.days.filter((x) => x !== n) : [...s.window.days, n] } })} className={cx('rounded-lg px-3 py-1 text-xs font-semibold', on ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-600 dark:bg-ink-800')}>{d}</button> })}</div>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Field label="If no answer, try again" hint="Times"><select className="input" value={s.retries} onChange={(e) => setSet({ retries: Number(e.target.value) })}>{[0, 1, 2, 3].map((n) => <option key={n} value={n}>{n === 0 ? 'Do not try again' : `${n} more time${n > 1 ? 's' : ''}`}</option>)}</select></Field>
          <Field label="Try again after"><select className="input" value={s.retry_gap_min} onChange={(e) => setSet({ retry_gap_min: Number(e.target.value) })}>{[[30, '30 minutes'], [60, '1 hour'], [120, '2 hours'], [240, '4 hours'], [1440, 'Next day']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          <Field label="Pause between calls"><select className="input" value={s.gap_sec} onChange={(e) => setSet({ gap_sec: Number(e.target.value) })}>{[[5, '5 seconds'], [10, '10 seconds'], [30, '30 seconds'], [60, '1 minute']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        </div>
      </Step>
      <div className="flex items-center justify-end gap-3">
        {!campaign && <span className="text-sm text-slate-500">{people ? `${people} people will be called` : 'Choose who to call'}</span>}
        {campaign && <button className="btn-secondary" onClick={onDone}>Cancel</button>}
        <button className="btn-primary" disabled={busy || !f.name || !f.agent_id || (!campaign && !people)} onClick={save}>{busy && <Spinner />}{campaign ? 'Save changes' : 'Make campaign'}</button>
      </div>
    </div>
  )
}

// The boxes on a report: a result and its count. Press one to see those people.
const BOX = ['interested', 'call_back', 'not_interested', 'do_not_call', 'wrong_number', 'no_answer', 'unclear', 'waiting']

function Report({ id }) {
  const { data: r, loading, reload } = useLoad(() => get(`/campaigns/${id}/report`), [id])
  const [only, setOnly] = useState('')
  const [edit, setEdit] = useState(false)
  const [mk, setMk] = useState(false)
  const [run, busy] = useAction()
  const nav = useNavigate()
  useEffect(() => { const t = setInterval(() => reload(true), 10000); return () => clearInterval(t) }, [reload])
  if (loading || !r) return <Loading />
  const c = r.campaign
  const o = r.outcomes || {}
  const n = (k) => o[k] || 0
  const rows = only ? r.rows.filter((x) => x.outcome === only || (only === 'waiting' && ['waiting', 'calling'].includes(x.outcome))) : r.rows
  const pct = (x) => (r.answered ? Math.round((x / r.answered) * 100) : 0)
  if (edit) return <div><button className="btn-ghost btn-sm mb-2" onClick={() => setEdit(false)}><ArrowLeft className="h-4 w-4" />Back to the report</button><CampaignForm campaign={c} onDone={() => { setEdit(false); reload() }} /></div>
  return (
    <div>
      <button className="btn-ghost btn-sm mb-2" onClick={() => nav('/campaigns')}><ArrowLeft className="h-4 w-4" />All campaigns</button>
      <PageHeader icon={Megaphone} title={c.name} subtitle={`${c.agent?.name || 'No agent'} · ${c.settings?.window?.start} to ${c.settings?.window?.end}${c.settings?.description ? ` · ${c.settings.description}` : ''}`} actions={<>
        <Badge color={{ running: 'green', paused: 'amber', completed: 'blue' }[c.status] || 'gray'}>{STATUS_NAME[c.status] || c.status}</Badge>
        {r.waiting > 0 && <button className="btn-primary" onClick={() => nav(`/phone-link?campaign=${c.id}`)}><Play className="h-4 w-4" />{c.status === 'running' ? 'Open calling page' : 'Start calling'}</button>}
        {c.status === 'running' && <button className="btn-secondary" disabled={busy} onClick={() => run(() => post(`/campaigns/${id}/status`, { status: 'paused' }), 'Paused. The current call finishes first.').then(() => reload())}><Pause className="h-4 w-4" />Pause</button>}
        <button className="btn-secondary" onClick={() => setEdit(true)}><Pencil className="h-4 w-4" />Edit</button>
        <button className="btn-secondary" onClick={() => download(`/campaigns/${id}/report/export`, `${c.name}.csv`)}><Download className="h-4 w-4" />Download</button>
        <button className="btn-ghost" title="Delete campaign" onClick={() => confirm('Delete this campaign? Its calls stay in Call history and its people stay in Leads.') && run(() => del(`/campaigns/${id}`), 'Deleted').then(() => nav('/campaigns'))}><Trash2 className="h-4 w-4" /></button>
      </>} />

      {r.waiting > 0 && c.status !== 'completed' && <div className="mb-4 flex items-start gap-2 rounded-xl bg-sky-50 p-3 text-sm text-sky-800 dark:bg-sky-900/20 dark:text-sky-200"><Smartphone className="mt-0.5 h-4 w-4 shrink-0" />Calls go out from your mobile through Phone Link on this PC. Press "Start calling" and keep that page open. You can pause any time, and it goes on from the same person.</div>}

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Big label="People in this campaign" value={r.total} />
        <Big label="Called" value={r.called} sub={r.total ? `${Math.round((r.called / r.total) * 100)}%` : ''} />
        <Big label="Answered and talked" value={r.answered} sub={`${r.minutes} min in all`} />
        <Big label="Interested" value={n('interested')} sub={r.answered ? `${pct(n('interested'))}% of those who talked` : ''} green />
      </div>
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
        {BOX.map((k) => {
          const v = k === 'waiting' ? r.waiting : n(k)
          const i = resultInfo(k)
          return (
            <button key={k} onClick={() => setOnly(only === k ? '' : k)} title={LEAD[k]?.help || 'Not called yet, or waiting to be called again'}
              className={cx('card p-3 text-left transition hover:ring-2 hover:ring-brand-300', only === k && 'ring-2 ring-brand-500')}>
              <div className="text-xl font-bold tabular-nums">{v}</div><div className="text-xs font-medium text-slate-500">{i.label}</div>
            </button>
          )
        })}
      </div>
      {Object.keys(r.app || {}).length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2 text-sm">{Object.entries(r.app).map(([k, v]) => <span key={k} className="rounded-lg bg-slate-100 px-2.5 py-1 dark:bg-ink-800"><CheckCircle2 className="mr-1 inline h-3.5 w-3.5 text-emerald-600" />{APP[k] || k}: <b>{v}</b></span>)}</div>
      )}

      <div className="card">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3 dark:border-ink-800">
          <div className="text-sm font-semibold">{only ? `${resultInfo(only).label}: ${rows.length}` : `Everyone: ${rows.length}`}</div>
          {only && <button className="btn-ghost btn-sm" onClick={() => setOnly('')}>Show everyone</button>}
          <span className="flex-1" />
          <button className="btn-secondary btn-sm" onClick={() => setMk(true)}><ListPlus className="h-3.5 w-3.5" />Make a list from results</button>
          {(n('no_answer') + n('failed')) > 0 && <button className="btn-secondary btn-sm" disabled={busy} onClick={() => run(() => post(`/campaigns/${id}/requeue`), (x) => `${x.requeued} people will be called again`).then(() => reload())}><RotateCcw className="h-3.5 w-3.5" />Call no-answers again</button>}
        </div>
        {!rows.length ? <Empty icon={Users} title="Nobody here" text={only ? 'Nobody has this result yet.' : 'This campaign has nobody to call. Press Edit to add people.'} /> : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Name</th><th>Phone</th><th>Result</th><th>What they need</th><th>App</th><th>Best time</th><th>Tries</th><th>Called</th><th>What happened</th></tr></thead>
              <tbody>{rows.map((x) => (
                <tr key={x.id}>
                  <td className="font-medium">{[x.contact?.first_name, x.contact?.last_name].filter(Boolean).join(' ') || '—'}</td>
                  <td className="font-mono text-xs">{x.contact?.phone}</td>
                  <td><LeadBadge status={x.outcome} />{x.status === 'queued' && x.next_attempt_at && <div className="mt-0.5 text-[11px] text-slate-500">again {fmtDateTime(x.next_attempt_at)}</div>}</td>
                  <td className="max-w-40 truncate text-xs" title={x.need || ''}>{x.need || '—'}</td>
                  <td className="text-xs">{APP[x.app_status] || '—'}</td>
                  <td className="max-w-28 truncate text-xs">{x.best_time || '—'}</td>
                  <td className="text-xs tabular-nums">{x.attempts}</td>
                  <td className="whitespace-nowrap text-xs text-slate-500">{x.called_at ? fmtDateTime(x.called_at) : '—'}{x.duration_ms > 0 && <div>{fmtDuration(x.duration_ms)}</div>}</td>
                  <td className="max-w-80 text-xs">{x.call_uid ? <a className="hover:text-brand-700" href={`/calls?open=${x.call_uid}`} title="Open the call: transcript and recording"><span className="line-clamp-2">{x.summary || 'Open the call'}</span><ExternalLink className="ml-1 inline h-3 w-3" /></a> : '—'}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
      <MakeList open={mk} id={id} outcomes={o} onClose={() => setMk(false)} name={c.name} />
    </div>
  )
}

function Big({ label, value, sub, green }) {
  return <div className="card p-4"><div className={cx('text-3xl font-bold tabular-nums', green && 'text-emerald-700 dark:text-emerald-300')}>{value}</div><div className="text-xs font-medium text-slate-500">{label}{sub && <span className="ml-1 text-slate-400">· {sub}</span>}</div></div>
}

/** Make a list from people with some results, for example everyone interested, to call them again with another agent. */
function MakeList({ open, id, outcomes, onClose, name }) {
  const [pick, setPick] = useState(['interested'])
  const [title, setTitle] = useState('')
  const [run, busy] = useAction()
  const nav = useNavigate()
  if (!open) return null
  const keys = Object.keys(outcomes).filter((k) => outcomes[k])
  const total = pick.reduce((s, k) => s + (outcomes[k] || 0), 0)
  return (
    <Modal open onClose={onClose} title="Make a list from results" subtitle="For example, put everyone who is interested in a list, and call them again with another agent and script."
      footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !total} onClick={() => run(() => post(`/campaigns/${id}/save-list`, { name: title || `${name}: ${pick.map((k) => resultInfo(k).label).join(', ')}`, outcomes: pick }), (l) => `List made with ${l.contacts_count} people`).then((l) => nav(`/lists/${l.id}`))}>{busy && <Spinner />}Make list of {total}</button></>}>
      <div className="space-y-3">
        <div className="grid gap-1.5 sm:grid-cols-2">{keys.map((k) => (
          <label key={k} className={cx('flex cursor-pointer items-center gap-2 rounded-xl border p-2.5 text-sm', pick.includes(k) ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/20' : 'border-slate-200 dark:border-ink-800')}>
            <input type="checkbox" checked={pick.includes(k)} onChange={(e) => setPick(e.target.checked ? [...pick, k] : pick.filter((x) => x !== k))} />
            <span className="flex-1">{resultInfo(k).label}</span><span className="text-xs text-slate-500">{outcomes[k]}</span>
          </label>
        ))}</div>
        <Field label="List name (optional)"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`${name}: Interested`} /></Field>
        <p className="flex items-start gap-1 text-xs text-slate-500"><Info className="mt-0.5 h-3.5 w-3.5" />Then open the list and press "Call this list" to start a new campaign for them.</p>
      </div>
    </Modal>
  )
}
