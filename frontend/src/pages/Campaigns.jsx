import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Send, Plus, Search, FileText, Play, Pause, Archive, CheckCircle2, Flame, UserPlus, MessageSquare, Mail, AtSign, Workflow, MoreHorizontal, Copy, Trash2, Pencil, BarChart3 } from 'lucide-react'
import { get, post, del } from '../lib/api'
import { Confirm, Empty, Loading, Menu, MenuItem, Modal, PageHeader, StatusBadge, cx, useAction } from '../components/ui'

export const CAMPAIGN_TYPES = [
  { type: 'sequence', icon: Workflow, title: 'Sequence', text: 'Multi-step: visit, invite, thank-you message and follow-ups, with branches for accepted and not accepted.', recommended: true },
  { type: 'invitation', icon: UserPlus, title: 'Invitation', text: 'Send connection requests with a personal note, withdraw them if they are ignored.' },
  { type: 'message', icon: MessageSquare, title: 'Send message', text: 'Message people who are already your 1st-degree connections.' },
  { type: 'warmup', icon: Flame, title: 'Warm up', text: 'Visit profiles, follow and like posts so people recognise you before you reach out.' },
  { type: 'inmail', icon: Mail, title: 'InMail', text: 'Free InMail to Open Profiles, no connection needed.' },
  { type: 'email_finder', icon: AtSign, title: 'Email finder', text: 'Find likely work email addresses for a list of contacts.' },
]

const TABS = [
  { value: 'all', label: 'All', icon: Send },
  { value: 'draft', label: 'Drafts', icon: FileText },
  { value: 'running', label: 'Running', icon: Play },
  { value: 'paused', label: 'Paused', icon: Pause },
  { value: 'archived', label: 'Archived', icon: Archive },
  { value: 'completed', label: 'Completed', icon: CheckCircle2 },
]

export function NewCampaignModal({ open, onClose }) {
  const nav = useNavigate()
  return (
    <Modal open={open} onClose={onClose} size="lg" title="Create a campaign" subtitle="Pick what this campaign should do. You can change every step in the builder.">
      <div className="grid gap-3 md:grid-cols-2">
        {CAMPAIGN_TYPES.map((t) => (
          <button key={t.type} onClick={() => nav(`/campaigns/new/${t.type}`)} className="group flex gap-3 rounded-xl border border-slate-200 p-4 text-left transition hover:border-brand-400 hover:bg-brand-50/40 dark:border-ink-800 dark:hover:bg-ink-800">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 group-hover:bg-brand-100 dark:bg-ink-800"><t.icon className="h-5 w-5" /></div>
            <div><div className="flex items-center gap-2 font-semibold">{t.title}{t.recommended && <span className="badge bg-brand-100 text-brand-800">Recommended</span>}</div><p className="mt-0.5 text-sm text-slate-500">{t.text}</p></div>
          </button>
        ))}
      </div>
    </Modal>
  )
}

const isReady = (c) => !!(c.linkedin_account_id && (c.steps || []).length && (c.stats?.leads || (c.settings?.lead_search?.enabled && String(c.settings.lead_search.keywords || '').trim())))

export default function Campaigns() {
  const [params, setParams] = useSearchParams()
  const nav = useNavigate()
  const [tab, setTab] = useState(params.get('status') || 'all')
  const [search, setSearch] = useState('')
  const [data, setData] = useState(null)
  const [create, setCreate] = useState(params.get('create') === '1')
  const [toDelete, setToDelete] = useState(null)
  const [run, busy] = useAction()

  const load = async () => setData(await get(`/campaigns?status=${tab}&search=${encodeURIComponent(search)}`))
  useEffect(() => { const t = setTimeout(load, search ? 250 : 0); return () => clearTimeout(t) }, [tab, search])
  useEffect(() => {
    if (false) {
      const first = TABS.find((t) => data.counts[t.value] > 0)
      if (first) setTab(first.value)
    }
  }, [data])

  const setStatus = async (c, status) => { await run(() => post(`/campaigns/${c.id}/status`, { status }), `Campaign ${status === 'running' ? 'started' : status}`); load() }

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader icon={Send} title="Campaigns" subtitle="Create, run and track your outreach sequences."
        actions={<button className="btn-primary" onClick={() => setCreate(true)}><Plus className="h-4 w-4" />Create campaign</button>} />
      <div className="mb-4 grid grid-cols-3 gap-1 sm:grid-cols-6 rounded-2xl bg-slate-100 p-1 dark:bg-ink-900">
        {TABS.map((t) => (
          <button key={t.value} onClick={() => { setTab(t.value); setParams({ status: t.value }) }} className={cx('flex items-center justify-center gap-2 rounded-xl py-2 text-sm font-semibold', tab === t.value ? 'bg-white text-brand-800 shadow-sm dark:bg-ink-800 dark:text-brand-200' : 'text-slate-500 hover:text-slate-800')}>
            <t.icon className="h-4 w-4" />{t.label}<span className="rounded-full bg-slate-200/70 px-1.5 text-[11px] dark:bg-ink-950">{data?.counts?.[t.value] || 0}</span>
          </button>
        ))}
      </div>
      <div className="card">
        <div className="flex justify-end border-b border-slate-100 p-3 dark:border-ink-800">
          <div className="relative w-72"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input className="input pl-9" placeholder="Search campaigns" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        </div>
        {!data ? <Loading /> : data.campaigns.length === 0 ? (
          <Empty title="No campaigns here" text={search ? 'Try another search.' : 'Create a campaign to start reaching out.'} action={<button className="btn-primary" onClick={() => setCreate(true)}><Plus className="h-4 w-4" />Create campaign</button>} />
        ) : (
          <table className="w-full text-sm">
            <thead className="table-head"><tr>
              <th className="px-4 py-2.5">Campaign</th><th className="px-4 py-2.5">Progress</th><th className="px-4 py-2.5">Invites</th><th className="px-4 py-2.5">Accepted</th><th className="px-4 py-2.5">Replies</th><th className="px-4 py-2.5">Schedule</th><th className="px-4 py-2.5 text-right">Action</th>
            </tr></thead>
            <tbody>{data.campaigns.map((c) => {
              const s = c.stats
              const sch = c.schedule || {}
              return (
                <tr key={c.id} className="table-row">
                  <td className="px-4 py-3">
                    <Link to={`/campaigns/${c.id}`} className="font-semibold hover:text-brand-700">{c.name}</Link>
                    <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500"><StatusBadge status={c.status} />{c.status === 'running' && ['signed_out', 'expired'].includes(c.linkedin_account?.status) && <span className="badge bg-rose-50 text-rose-700 ring-1 ring-rose-200" title="The LinkedIn account is signed out. Nothing is sent and nobody is skipped until you sign in again.">Waiting for sign-in</span>}{c.settings?.lead_search?.enabled && c.settings?.finding_stopped && c.status === 'running' && <span className="badge bg-amber-50 text-amber-700 ring-1 ring-amber-200">Finding stopped</span>}<span className="capitalize">{c.type.replace('_', ' ')}</span>·<span>{c.linkedin_account?.name || 'No account'}</span>·<span>{s.leads} leads</span></div>
                  </td>
                  <td className="px-4 py-3"><div className="flex items-center gap-2"><div className="h-1.5 w-24 rounded-full bg-slate-100 dark:bg-ink-800"><div className="h-1.5 rounded-full bg-brand-600" style={{ width: `${s.progress}%` }} /></div><span className="text-xs tabular-nums">{s.progress}%</span></div></td>
                  <td className="px-4 py-3 tabular-nums">{s.invites}</td>
                  <td className="px-4 py-3 tabular-nums">{s.accepted} <span className="text-xs text-slate-400">({s.acceptance_rate}%)</span></td>
                  <td className="px-4 py-3 tabular-nums">{s.replied} <span className="text-xs text-slate-400">({s.reply_rate}%)</span></td>
                  <td className="px-4 py-3 text-xs text-slate-500">{sch.start || '09:00'}–{sch.end || '18:00'}<br />{c.linkedin_account?.timezone || 'Asia/Kolkata'}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-1">
                      {c.status === 'running' && <button className="btn-secondary btn-sm" disabled={busy} onClick={() => setStatus(c, 'paused')} title="Stops everything. Replies are still recorded."><Pause className="h-3.5 w-3.5" />Pause all</button>}
                      {['paused', 'completed'].includes(c.status) && <button className="btn-primary btn-sm" disabled={busy} onClick={() => setStatus(c, 'running')}><Play className="h-3.5 w-3.5" />Start</button>}
                      {c.status === 'draft' && (isReady(c)
                        ? <button className="btn-primary btn-sm" disabled={busy} onClick={() => setStatus(c, 'running')}><Play className="h-3.5 w-3.5" />Start</button>
                        : <button className="btn-secondary btn-sm" onClick={() => nav(`/campaigns/${c.id}/edit`)}><Pencil className="h-3.5 w-3.5" />Finish setup</button>)}
                      <Menu trigger={<button className="btn-ghost btn-sm"><MoreHorizontal className="h-4 w-4" /></button>}>
                        <MenuItem icon={BarChart3} onClick={() => nav(`/campaigns/${c.id}`)}>View stats & leads</MenuItem>
                        <MenuItem icon={Pencil} onClick={() => nav(`/campaigns/${c.id}/edit`)}>Edit</MenuItem>
                        <MenuItem icon={Copy} onClick={async () => { const r = await run(() => post(`/campaigns/${c.id}/duplicate`), 'Duplicated as draft'); nav(`/campaigns/${r.id}/edit`) }}>Duplicate</MenuItem>
                        {c.status !== 'archived' && <MenuItem icon={Archive} onClick={() => setStatus(c, 'archived')}>Archive</MenuItem>}
                        <MenuItem icon={Trash2} danger onClick={() => setToDelete(c)}>Delete</MenuItem>
                      </Menu>
                    </div>
                  </td>
                </tr>
              )
            })}</tbody>
          </table>
        )}
      </div>
      <NewCampaignModal open={create} onClose={() => setCreate(false)} />
      <Confirm open={!!toDelete} onClose={() => setToDelete(null)} danger busy={busy} title="Delete campaign?" text={`"${toDelete?.name}" and its lead progress will be deleted. Contacts stay in your list.`} confirmLabel="Delete"
        onConfirm={async () => { await run(() => del(`/campaigns/${toDelete.id}`), 'Campaign deleted'); setToDelete(null); load() }} />
    </div>
  )
}
