import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { SearchX, Play, Pause, Pencil, Archive, Eye, UserPlus, CheckCircle2, MessageSquare, Reply, Flame, Users, ArrowLeft, RefreshCw, Trash2, Plus, Search } from 'lucide-react'
import { get, post, fmtDateTime, fullName, timeAgo, dayKey } from '../lib/api'
import { Avatar, Badge, Empty, Loading, Pagination, Stat, StatusBadge, Tabs, label, useAction } from '../components/ui'
import { STEP_TYPES } from '../components/SequenceEditor'
import ContactDrawer from '../components/ContactDrawer'

function stepLabel(steps, path) {
  if (!path) return '—'
  const parts = path.split('.')
  let list = steps, s = null
  while (parts.length) {
    s = list?.[Number(parts.shift())]
    if (!s) return path
    if (parts.length) list = s[parts.shift()]
  }
  return `${STEP_TYPES[s.type]?.label || s.type}${path.includes('accepted') ? (path.includes('not_accepted') ? ' (not accepted)' : ' (accepted)') : ''}`
}

export default function CampaignDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const [c, setC] = useState(null)
  const [tab, setTab] = useState('leads')
  const [leads, setLeads] = useState(null)
  const [leadStatus, setLeadStatus] = useState('')
  const [leadDid, setLeadDid] = useState('')
  const [page, setPage] = useState(1)
  const [activity, setActivity] = useState(null)
  const [chart, setChart] = useState([])
  const [variants, setVariants] = useState([])
  const [openId, setOpenId] = useState(null)
  const [selected, setSelected] = useState([])
  const [run, busy] = useAction()

  const load = async () => {
    const [cc, ch, v] = await Promise.all([get(`/campaigns/${id}`), get(`/campaigns/${id}/chart`), get(`/campaigns/${id}/variants`)])
    setC(cc); setChart(ch); setVariants(v)
  }
  const loadLeads = async () => setLeads(await get(`/campaigns/${id}/leads?page=${page}&status=${leadStatus}&did=${leadDid}`))
  useEffect(() => { load() }, [id])
  useEffect(() => { loadLeads() }, [id, page, leadStatus, leadDid])
  useEffect(() => { if (tab === 'activity') get(`/campaigns/${id}/activity`).then(setActivity) }, [tab, id])
  useEffect(() => {
    const h = () => { load(); loadLeads(); if (tab === 'activity') get(`/campaigns/${id}/activity`).then(setActivity) }
    window.addEventListener('pl:refresh', h)
    const t = setInterval(h, 15000)
    return () => { window.removeEventListener('pl:refresh', h); clearInterval(t) }
  }, [id, tab, page, leadStatus])

  if (!c) return <Loading />
  const s = c.stats
  const finding = !!c?.settings?.lead_search?.enabled
  const findingStopped = !!c?.settings?.finding_stopped
  const setFinding = async (stopped) => { await run(() => post(`/campaigns/${id}/finding`, { stopped }), stopped ? 'Stopped finding new leads. People already found carry on.' : 'Finding new leads again'); load() }
  const DID = { visit: 'Profile visits', invite: 'Invitations', accepted: 'Accepted', message: 'Messages', replied: 'Replied' }
  const showDid = (k) => {
    const next = leadDid === k ? '' : k
    setLeadDid(next); setLeadStatus(''); setTab('leads'); setPage(1)
    setTimeout(() => document.getElementById('campaign-leads')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }
  const setStatus = async (status) => { await run(() => post(`/campaigns/${id}/status`, { status }), `Campaign ${status === 'running' ? 'running' : status}`); load() }

  const days = [...Array(14)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - 13 + i); return dayKey(d) })
  const chartData = days.map((d) => {
    const row = { day: new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) }
    for (const t of ['visit', 'invite', 'message', 'reply']) row[t] = chart.filter((x) => x.d === d && x.type === t).reduce((a, x) => a + Number(x.n), 0)
    return row
  })

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/campaigns" className="mb-1 inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-brand-700"><ArrowLeft className="h-3.5 w-3.5" />Campaigns</Link>
          <h1 className="flex items-center gap-2 text-xl font-bold">{c.name}<StatusBadge status={c.status} />{c.status === 'running' && ['signed_out', 'expired'].includes(c.linkedin_account?.status) && <span className="badge bg-rose-50 text-rose-700 ring-1 ring-rose-200" title="The LinkedIn account is signed out. Nothing is sent and nobody is skipped until you sign in again.">Waiting for sign-in</span>}{finding && findingStopped && c.status === 'running' && <span className="badge bg-amber-50 text-amber-700 ring-1 ring-amber-200">Finding stopped</span>}</h1>
          <p className="text-sm text-slate-500"><span className="capitalize">{c.type.replace('_', ' ')}</span> · {c.linkedin_account?.name} · started {c.started_at ? fmtDateTime(c.started_at) : 'not yet'}</p>
        </div>
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={() => { load(); loadLeads() }}><RefreshCw className="h-4 w-4" /></button>
          <button className="btn-secondary" onClick={() => nav(`/campaigns/${id}/edit`)}><Pencil className="h-4 w-4" />Edit</button>
          {finding && ['running', 'completed', 'paused'].includes(c.status) && (findingStopped
            ? <button className="btn-secondary" disabled={busy} onClick={() => setFinding(false)} title="Search LinkedIn for new people again"><Search className="h-4 w-4" />Resume finding leads</button>
            : <button className="btn-secondary" disabled={busy} onClick={() => setFinding(true)} title="No new people are added. People already found keep going through their steps."><SearchX className="h-4 w-4" />Stop finding new leads</button>)}
          {c.status === 'running' && <button className="btn-secondary" disabled={busy} onClick={() => setStatus('paused')} title="Stops everything: invites, messages, visits and likes. Replies are still recorded."><Pause className="h-4 w-4" />Pause all</button>}
          {['paused', 'draft', 'completed'].includes(c.status) && <button className="btn-primary" disabled={busy} onClick={() => setStatus('running')}><Play className="h-4 w-4" />{c.status === 'draft' ? 'Launch' : 'Start'}</button>}
          {c.status !== 'archived' && c.status !== 'running' && <button className="btn-ghost" onClick={() => setStatus('archived')}><Archive className="h-4 w-4" />Archive</button>}
        </div>
      </div>

      {c.settings?.lead_search?.enabled && (
        <div className="card mb-3 flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
          <Search className="h-4 w-4 text-brand-700" />
          <span>Finds people on LinkedIn for <b>“{c.settings.lead_search.keywords}”</b>{c.settings.lead_search.max_leads ? `, up to ${c.settings.lead_search.max_leads} people` : ', no limit on people'}.</span>
          <span className="text-slate-500">{findingStopped ? 'Finding new leads is stopped. People already found keep going through their steps.' : c.settings.lead_search_state?.done ? 'Search finished.' : c.status === 'running' ? 'Searches again when the queue runs low (working hours only).' : 'Starts searching after launch.'} {c.settings.lead_search_state?.message || ''}</span>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat icon={Users} label="Leads" value={s.leads} sub={`${s.progress}% done`} onClick={() => showDid('')} active={tab === 'leads' && !leadDid && !leadStatus} />
        <Stat icon={Eye} label="Profile visits" value={s.visits} color="text-sky-700 bg-sky-50" onClick={() => showDid('visit')} active={leadDid === 'visit'} />
        <Stat icon={UserPlus} label="Invitations" value={s.invites} onClick={() => showDid('invite')} active={leadDid === 'invite'} />
        <Stat icon={CheckCircle2} label="Accepted" value={s.accepted} sub={`${s.acceptance_rate}%`} color="text-emerald-700 bg-emerald-50" onClick={() => showDid('accepted')} active={leadDid === 'accepted'} />
        <Stat icon={MessageSquare} label="Messages" value={s.messages} color="text-violet-700 bg-violet-50" onClick={() => showDid('message')} active={leadDid === 'message'} />
        <Stat icon={Reply} label="Replied" value={s.replied} sub={`${s.reply_rate}%`} color="text-amber-700 bg-amber-50" onClick={() => showDid('replied')} active={leadDid === 'replied'} />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="card p-5 lg:col-span-2">
          <h2 className="mb-3 font-bold">Daily activity</h2>
          <div className="h-56"><ResponsiveContainer><BarChart data={chartData} margin={{ left: -20 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" /><XAxis dataKey="day" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} /><YAxis allowDecimals={false} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="visit" name="Visits" stackId="a" fill="#7dd3fc" /><Bar dataKey="invite" name="Invitations" stackId="a" fill="#0d9479" /><Bar dataKey="message" name="Messages" stackId="a" fill="#8b5cf6" /><Bar dataKey="reply" name="Replies" stackId="a" fill="#f59e0b" radius={[4, 4, 0, 0]} />
          </BarChart></ResponsiveContainer></div>
        </div>
        <div className="card p-5">
          <h2 className="mb-3 font-bold">Lead status</h2>
          <div className="space-y-2">
            {['queued', 'in_progress', 'waiting', 'replied', 'completed', 'skipped', 'failed'].map((k) => (
              <button key={k} onClick={() => { setLeadStatus(leadStatus === k ? '' : k); setLeadDid(''); setTab('leads'); setPage(1) }} className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50 dark:hover:bg-ink-800">
                <StatusBadge status={k} /><span className="font-semibold tabular-nums">{s.by_status?.[k] || 0}</span>
              </button>
            ))}
          </div>
          <div className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm dark:bg-emerald-900/20"><Flame className="h-4 w-4 text-emerald-700" /><b>{s.interested}</b> interested leads</div>
          {variants.length > 1 && (
            <div className="mt-4">
              <h3 className="mb-1 text-xs font-bold uppercase text-slate-500">A/B variants</h3>
              {variants.map((v) => <div key={v.type + v.variant} className="flex justify-between text-sm"><span>{label(v.type)} {v.variant}</span><span className="tabular-nums">{v.sent} sent{v.type === 'invite' && ` · ${v.sent ? Math.round((v.accepted / v.sent) * 100) : 0}% accepted`}</span></div>)}
            </div>
          )}
        </div>
      </div>

      <div className="card" id="campaign-leads">
        <div className="flex items-center justify-between px-4 pt-2">
          <Tabs value={tab} onChange={setTab} tabs={[{ value: 'leads', label: 'Leads', count: s.leads }, { value: 'activity', label: 'Activity log' }, { value: 'sequence', label: 'Sequence' }]} className="flex-1 border-0" />
          {tab === 'leads' && <Link to="/contacts" className="btn-secondary btn-sm"><Plus className="h-3.5 w-3.5" />Add leads from Contacts</Link>}
        </div>
        <div className="border-t border-slate-100 dark:border-ink-800">
          {tab === 'leads' && (leadDid || leadStatus) && (
            <div className="flex items-center gap-2 px-4 py-2 text-sm">
              <span className="text-slate-500">Showing:</span>
              <span className="badge bg-brand-50 text-brand-700 ring-1 ring-brand-200">{leadDid ? DID[leadDid] : label(leadStatus)}{leads ? ` · ${leads.total}` : ''}</span>
              <button className="text-xs font-semibold text-slate-500 hover:text-brand-700" onClick={() => { setLeadDid(''); setLeadStatus(''); setPage(1) }}>Show all leads</button>
            </div>
          )}
          {tab === 'leads' && (!leads ? <Loading /> : leads.data.length === 0 ? <Empty title="No leads" text={leadDid ? 'Nobody here yet.' : leadStatus ? 'No leads with this status.' : 'Add leads from Contacts or the builder.'} /> : (
            <>
              {selected.length > 0 && <div className="flex items-center gap-2 bg-brand-50 px-4 py-2 text-sm dark:bg-ink-800/60"><b>{selected.length} selected</b><button className="btn-secondary btn-sm text-rose-600" onClick={async () => { await run(() => post(`/campaigns/${id}/leads/remove`, { lead_ids: selected }), 'Removed from campaign'); setSelected([]); loadLeads(); load() }}><Trash2 className="h-3.5 w-3.5" />Remove from campaign</button></div>}
              <table className="w-full text-sm">
                <thead className="table-head"><tr><th className="w-10 px-3 py-2.5"></th><th className="px-3 py-2.5">Lead</th><th className="px-3 py-2.5">Status</th><th className="px-3 py-2.5">Current step</th><th className="px-3 py-2.5">{leadDid ? 'When' : 'Next action'}</th><th className="px-3 py-2.5">Connection</th><th className="px-3 py-2.5">Note</th></tr></thead>
                <tbody>{leads.data.map((l) => (
                  <tr key={l.id} className="table-row">
                    <td className="px-3 py-2.5"><input type="checkbox" checked={selected.includes(l.id)} onChange={() => setSelected(selected.includes(l.id) ? selected.filter((x) => x !== l.id) : [...selected, l.id])} /></td>
                    <td className="px-3 py-2.5"><button className="flex items-center gap-2 text-left" onClick={() => setOpenId(l.contact_id)}><Avatar name={fullName(l.contact)} src={l.contact?.avatar_url} /><span><span className="block font-semibold hover:text-brand-700">{fullName(l.contact)}</span><span className="block max-w-xs truncate text-xs text-slate-500">{l.contact?.headline}</span></span></button></td>
                    <td className="px-3 py-2.5"><StatusBadge status={l.status} />{l.variant && l.variant !== 'A' && <Badge className="ml-1">Var {l.variant}</Badge>}</td>
                    <td className="px-3 py-2.5 text-xs">{l.status === 'waiting' ? 'Waiting for acceptance' : ['completed', 'replied', 'skipped'].includes(l.status) ? '—' : stepLabel(c.steps, l.current_step || '0')}</td>
                    <td className="px-3 py-2.5 text-xs text-slate-500">{leadDid ? (l.did_at ? fmtDateTime(l.did_at) : '—') : l.next_action_at ? fmtDateTime(l.next_action_at) : '—'}</td>
                    <td className="px-3 py-2.5">{l.contact?.connection_status !== 'none' ? <StatusBadge status={l.contact?.connection_status} /> : <span className="text-xs text-slate-400">—</span>}</td>
                    <td className="px-3 py-2.5 text-xs text-slate-500">{l.skip_reason || (l.replied_at ? `Replied ${timeAgo(l.replied_at)}` : '')}</td>
                  </tr>
                ))}</tbody>
              </table>
              <Pagination meta={leads} onPage={setPage} />
            </>
          ))}
          {tab === 'activity' && (!activity ? <Loading /> : activity.length === 0 ? <Empty title="No activity yet" text="Actions appear here as the engine works through the sequence." /> : (
            <div className="divide-y divide-slate-100 dark:divide-ink-800">
              {activity.map((a) => (
                <div key={a.id} className="flex items-start gap-3 px-4 py-2.5 text-sm">
                  <span className={`mt-1.5 h-2 w-2 rounded-full ${a.status === 'failed' ? 'bg-rose-500' : ['skipped', 'retried'].includes(a.status) ? 'bg-amber-400' : 'bg-brand-500'}`} />
                  <div className="flex-1"><b>{label(a.type)}</b> · {fullName(a.contact)} {a.status === 'simulated' && <span className="text-xs text-slate-400">(simulated)</span>}{a.status === 'failed' && <span className="text-xs text-rose-600"> failed: {a.meta?.error}</span>}{['skipped', 'retried'].includes(a.status) && <span className="text-xs text-amber-700"> {a.status}: {a.meta?.error}</span>}
                    {a.body && <div className="mt-0.5 line-clamp-2 text-xs text-slate-500">{a.body}</div>}</div>
                  <span className="text-xs text-slate-400">{fmtDateTime(a.created_at)}</span>
                </div>
              ))}
            </div>
          ))}
          {tab === 'sequence' && (
            <div className="p-5">
              <SequenceView steps={c.steps} />
              <button className="btn-secondary mt-4" onClick={() => nav(`/campaigns/${id}/edit`)}><Pencil className="h-4 w-4" />Edit sequence</button>
            </div>
          )}
        </div>
      </div>
      <ContactDrawer id={openId} onClose={() => setOpenId(null)} />
    </div>
  )
}

function SequenceView({ steps, depth = 0 }) {
  return (
    <ol className={depth ? 'ml-6 mt-2 border-l-2 border-dashed border-slate-200 pl-4 dark:border-ink-800' : ''}>
      {steps.map((s, i) => {
        const m = STEP_TYPES[s.type]
        return (
          <li key={s.id || i} className="mb-3">
            <div className="flex items-center gap-2 text-sm"><span className={`grid h-7 w-7 place-items-center rounded-lg ${m.color}`}><m.icon className="h-3.5 w-3.5" /></span><b>{m.label}</b><span className="text-xs text-slate-500">after {s.delay?.value || 0} {s.delay?.unit}</span>{s.ai && <Badge color="violet">AI written</Badge>}</div>
            {(s.note || s.body) && !s.ai && <p className="ml-9 mt-1 whitespace-pre-wrap rounded-lg bg-slate-50 p-2 text-xs text-slate-600 dark:bg-ink-950">{s.note || s.body}</p>}
            {s.type === 'invite' && (
              <div className="ml-9 mt-2 grid gap-2 md:grid-cols-2">
                <div><div className="text-xs font-bold text-emerald-700">If accepted</div>{s.accepted?.length ? <SequenceView steps={s.accepted} depth={depth + 1} /> : <p className="text-xs text-slate-400">Nothing</p>}</div>
                <div><div className="text-xs font-bold text-rose-600">If not accepted in {s.accept_wait_days} days</div>{s.not_accepted?.length ? <SequenceView steps={s.not_accepted} depth={depth + 1} /> : <p className="text-xs text-slate-400">Nothing</p>}</div>
              </div>
            )}
          </li>
        )
      })}
    </ol>
  )
}
