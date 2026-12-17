import { Link, useNavigate } from 'react-router-dom'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from 'recharts'
import { CheckCircle2, Circle, Upload, Send, UserPlus, MessageSquare, Reply, Flame, CalendarCheck, ClipboardCheck, AlarmClock, ArrowRight, RefreshCw, Settings2, BookOpen, Plug } from 'lucide-react'
import { Linkedin } from '../components/icons'
import { get, post, timeAgo, fullName, dayKey } from '../lib/api'
import { useAuth } from '../lib/auth'
import { Avatar, Loading, Stat, StatusBadge, useLoad, useToast, label } from '../components/ui'

const TYPE_LABEL = { visit: 'visited', invite: 'invited', accepted: 'accepted your invitation', message: 'messaged', inmail: 'sent InMail to', reply: 'replied', withdraw: 'withdrew invite to', follow: 'followed', like: 'liked a post of', email: 'emailed', email_found: 'found email for' }
import { MemberHome } from './Team'

export default function Dashboard() {
  const { user } = useAuth()
  const nav = useNavigate()
  const toast = useToast()
  const { data, loading, reload } = useLoad(() => get('/dashboard'))
  if (loading || !data) return <Loading />
  if (data.member) return <MemberHome data={data} />
  const k = data.kpis
  const steps = [
    { done: data.getting_started.linkedin, title: 'Connect your LinkedIn account', text: 'All outreach runs through your own LinkedIn profile.', to: '/linkedin-accounts', cta: 'Add account', icon: Linkedin },
    { done: data.getting_started.leads, title: 'Import your leads', text: 'From a LinkedIn or Sales Navigator search, profile links, or a CSV file.', to: '/contacts?import=1', cta: 'Import leads', icon: Upload },
    { done: data.getting_started.campaign, title: 'Launch your first campaign', text: 'Build the sequence, personalise the messages, set the schedule.', to: '/campaigns?create=1', cta: 'Create campaign', icon: Send },
  ]
  const doneCount = steps.filter((s) => s.done).length

  const days = [...Array(14)].map((_, i) => {
    const d = new Date(); d.setDate(d.getDate() - 13 + i)
    return dayKey(d)
  })
  const chart = days.map((d) => {
    const row = { day: new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) }
    for (const t of ['invite', 'accepted', 'message', 'reply']) row[t] = data.chart.filter((c) => c.d === d && c.type === t).reduce((a, c) => a + Number(c.n), 0)
    return row
  })

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Hi {user?.first_name || user?.name?.split(' ')[0]} 👋</h1>
          <p className="text-sm text-slate-500">Here is how your LinkedIn outreach is doing over the last 30 days.</p>
        </div>
        <button className="btn-secondary btn-sm" onClick={reload}><RefreshCw className="h-3.5 w-3.5" />Refresh</button>
      </div>

      {doneCount < 3 && (
        <div className="card p-5">
          <div className="mb-4 flex items-center justify-between">
            <div><h2 className="font-bold">Get started</h2><p className="text-sm text-slate-500">Three steps from a fresh install to live outreach.</p></div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">{doneCount} of 3 done<div className="h-1.5 w-24 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-brand-600" style={{ width: `${(doneCount / 3) * 100}%` }} /></div></div>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            {steps.map((s, i) => (
              <div key={i} className={`rounded-xl border p-4 ${s.done ? 'border-brand-200 bg-brand-50/50 dark:border-brand-900 dark:bg-brand-900/10' : 'border-slate-200 dark:border-ink-800'}`}>
                <div className="flex items-center gap-2 font-semibold">{s.done ? <CheckCircle2 className="h-5 w-5 text-brand-600" /> : <Circle className="h-5 w-5 text-slate-300" />}{s.title}</div>
                <p className="mt-1 text-sm text-slate-500">{s.text}</p>
                {!s.done && <Link to={s.to} className="btn-primary btn-sm mt-3"><s.icon className="h-3.5 w-3.5" />{s.cta}</Link>}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={UserPlus} label="Invitations sent" value={k.invites} />
        <Stat icon={CheckCircle2} label="Acceptance rate" value={`${k.acceptance_rate}%`} sub={`${k.accepted} accepted`} color="text-emerald-700 bg-emerald-50" />
        <Stat icon={MessageSquare} label="Messages sent" value={k.messages} color="text-sky-700 bg-sky-50" />
        <Stat icon={Reply} label="Reply rate" value={`${k.reply_rate}%`} sub={`${k.replies} replies`} color="text-violet-700 bg-violet-50" />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="card p-5 lg:col-span-2">
          <h2 className="mb-3 font-bold">Activity, last 14 days</h2>
          <div className="h-64">
            <ResponsiveContainer>
              <AreaChart data={chart} margin={{ left: -20, right: 8 }}>
                <defs>{[['invite', '#0d9479'], ['accepted', '#22c55e'], ['message', '#0ea5e9'], ['reply', '#8b5cf6']].map(([k2, c]) => (
                  <linearGradient key={k2} id={`g-${k2}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={c} stopOpacity={0.25} /><stop offset="100%" stopColor={c} stopOpacity={0} /></linearGradient>
                ))}</defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                <Area type="monotone" dataKey="invite" name="Invitations" stroke="#0d9479" fill="url(#g-invite)" strokeWidth={2} />
                <Area type="monotone" dataKey="accepted" name="Accepted" stroke="#22c55e" fill="url(#g-accepted)" strokeWidth={2} />
                <Area type="monotone" dataKey="message" name="Messages" stroke="#0ea5e9" fill="url(#g-message)" strokeWidth={2} />
                <Area type="monotone" dataKey="reply" name="Replies" stroke="#8b5cf6" fill="url(#g-reply)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="card p-5">
          <h2 className="mb-3 font-bold">Lead funnel</h2>
          <div className="space-y-3">
            {data.funnel.map((f, i) => {
              const max = data.funnel[0].value || 1
              return (
                <div key={f.label}>
                  <div className="mb-1 flex justify-between text-sm"><span className="font-medium">{f.label}</span><span className="font-semibold tabular-nums">{f.value}</span></div>
                  <div className="h-2.5 rounded-full bg-slate-100 dark:bg-ink-800"><div className="h-2.5 rounded-full" style={{ width: `${Math.max(2, (f.value / max) * 100)}%`, background: ['#94a3b8', '#0ea5e9', '#0d9479', '#8b5cf6', '#22c55e'][i] }} /></div>
                </div>
              )
            })}
          </div>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <Link to="/inbox?tab=approve" className="rounded-xl bg-amber-50 p-3 hover:bg-amber-100 dark:bg-amber-900/20"><ClipboardCheck className="h-4 w-4 text-amber-700" /><div className="mt-1 text-lg font-bold">{k.to_approve}</div><div className="text-xs text-slate-600">Replies to approve</div></Link>
            <Link to="/inbox?filter=needs_reply" className="rounded-xl bg-rose-50 p-3 hover:bg-rose-100 dark:bg-rose-900/20"><Reply className="h-4 w-4 text-rose-700" /><div className="mt-1 text-lg font-bold">{k.needs_reply}</div><div className="text-xs text-slate-600">Need your reply</div></Link>
            <Link to="/pipeline" className="rounded-xl bg-emerald-50 p-3 hover:bg-emerald-100 dark:bg-emerald-900/20"><Flame className="h-4 w-4 text-emerald-700" /><div className="mt-1 text-lg font-bold">{k.interested}</div><div className="text-xs text-slate-600">Interested leads</div></Link>
            <Link to="/reminders" className="rounded-xl bg-sky-50 p-3 hover:bg-sky-100 dark:bg-sky-900/20"><AlarmClock className="h-4 w-4 text-sky-700" /><div className="mt-1 text-lg font-bold">{k.reminders_due}</div><div className="text-xs text-slate-600">Follow-ups due today</div></Link>
          </div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="card lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-ink-800">
            <div><h2 className="font-bold">LinkedIn accounts</h2><p className="text-xs text-slate-500">{data.accounts.length} connected · {data.accounts.filter((a) => a.status !== 'connected').length} need attention</p></div>
            <Link to="/linkedin-accounts" className="btn-secondary btn-sm">Manage</Link>
          </div>
          {data.accounts.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500">No LinkedIn account yet. <Link to="/linkedin-accounts" className="font-semibold text-brand-700">Add one</Link></div>
          ) : data.accounts.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center gap-4 border-b border-slate-100 px-5 py-3 last:border-0 dark:border-ink-800">
              <Avatar name={a.name} src={a.avatar_url} size="h-10 w-10 text-sm" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 font-semibold">{a.name}<StatusBadge status={a.status} />{a.driver === 'simulated' && <span className="badge bg-slate-100 text-slate-500">simulated</span>}</div>
                <div className="truncate text-xs text-slate-500">{a.headline}</div>
              </div>
              <div className="flex gap-4 text-xs">
                {['invite', 'message', 'visit'].map((t) => <div key={t} className="text-center"><div className="font-bold tabular-nums">{a.usage[t].used}{a.usage[t].limit ? `/${a.usage[t].limit}` : ''}</div><div className="text-slate-500">{label(t)}s</div></div>)}
              </div>
              {a.status !== 'connected' ? (
                <button className="btn-primary btn-sm" onClick={async () => { try { await post(`/linkedin-accounts/${a.id}/reconnect`); toast('Reconnected'); reload() } catch (e) { toast(e.message, 'error') } }}>Reconnect</button>
              ) : <button className="btn-ghost btn-sm" onClick={() => nav('/linkedin-accounts')}><Settings2 className="h-3.5 w-3.5" />Settings</button>}
            </div>
          ))}
        </div>
        <div className="card">
          <div className="border-b border-slate-100 px-5 py-4 dark:border-ink-800"><h2 className="font-bold">Recent activity</h2></div>
          <div className="max-h-80 overflow-y-auto scroll-thin">
            {data.recent.length === 0 && <p className="p-5 text-sm text-slate-500">Nothing yet. Launch a campaign to see activity here.</p>}
            {data.recent.map((a) => (
              <div key={a.id} className="flex items-start gap-3 px-5 py-2.5 text-sm">
                <div className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${a.status === 'failed' ? 'bg-rose-500' : a.type === 'reply' ? 'bg-violet-500' : a.type === 'accepted' ? 'bg-emerald-500' : 'bg-brand-500'}`} />
                <div className="min-w-0 flex-1">
                  <span className="font-semibold">{a.type === 'accepted' || a.type === 'reply' ? fullName(a.contact) : 'You'}</span>{' '}
                  {a.type === 'accepted' || a.type === 'reply' ? TYPE_LABEL[a.type] : <>{TYPE_LABEL[a.type] || a.type} <span className="font-semibold">{fullName(a.contact)}</span></>}
                  {a.status === 'failed' && <span className="text-rose-600"> (failed)</span>}
                  <div className="text-xs text-slate-400">{timeAgo(a.created_at)}{a.campaign && ` · ${a.campaign.name}`}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <Link to="/integrations" className="card flex items-center gap-3 p-4 hover:border-brand-300"><Plug className="h-5 w-5 text-brand-700" /><div className="flex-1"><div className="font-semibold">Integrations</div><div className="text-xs text-slate-500">Slack, HubSpot, webhooks, API</div></div><ArrowRight className="h-4 w-4 text-slate-400" /></Link>
        <Link to="/knowledge-base" className="card flex items-center gap-3 p-4 hover:border-brand-300"><BookOpen className="h-5 w-5 text-brand-700" /><div className="flex-1"><div className="font-semibold">Knowledge base</div><div className="text-xs text-slate-500">What the AI knows when it drafts replies</div></div><ArrowRight className="h-4 w-4 text-slate-400" /></Link>
        <Link to="/settings/templates" className="card flex items-center gap-3 p-4 hover:border-brand-300"><CalendarCheck className="h-5 w-5 text-brand-700" /><div className="flex-1"><div className="font-semibold">Templates</div><div className="text-xs text-slate-500">Reusable invitations and messages</div></div><ArrowRight className="h-4 w-4 text-slate-400" /></Link>
      </div>
    </div>
  )
}
