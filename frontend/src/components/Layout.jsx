import { Suspense, useEffect, useState } from 'react'
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Home, BookOpen, Users, Network, Send, Inbox, KanbanSquare, AlarmClock, Radio, Mail,
  AlertTriangle, UsersRound, Check, Settings, Plug, LogOut, ChevronDown, Play, ShieldCheck, ShieldAlert, PauseCircle, Gauge, Sun, Moon, Monitor, FolderKanban, Puzzle,
} from 'lucide-react'
import { Linkedin } from './icons'
import { useAuth } from '../lib/auth'
import { get, post, put } from '../lib/api'
import { Avatar, Loading, Menu, MenuItem, Spinner, cx, useToast } from './ui'
import AppSwitcher from './AppSwitcher'

const NAV = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/knowledge-base', label: 'Knowledge base', icon: BookOpen },
  { section: 'Outreach' },
  { to: '/contacts', label: 'Contacts', icon: Users },
  { to: '/connections', label: 'Connections', icon: Network },
  { to: '/campaigns', label: 'Campaigns', icon: Send },
  { to: '/inbox', label: 'Inbox', icon: Inbox, badge: 'inbox' },
  { to: '/pipeline', label: 'Pipeline', icon: KanbanSquare },
  { to: '/team', label: 'Sales team', icon: UsersRound, admin: true },
  { to: '/reminders', label: 'Reminders', icon: AlarmClock },
  { to: '/social-signals', label: 'Social signals', icon: Radio },
  { section: 'Senders' },
  { to: '/linkedin-accounts', label: 'LinkedIn accounts', icon: Linkedin },
  { to: '/email-accounts', label: 'Email accounts', icon: Mail },
  { section: 'Tools' },
  { to: '/chrome-extension', label: 'Chrome extension', icon: Puzzle },
]

// What a sales team member can open (the server enforces the same rules).
const MEMBER_PAGES = ['/', '/contacts', '/inbox', '/pipeline', '/reminders', '/settings']
const memberCanOpen = (path) => MEMBER_PAGES.some((p) => (p === '/' ? path === '/' : path === p || path.startsWith(p + '/')))

function SafetyPill({ safety }) {
  if (!safety) return null
  if (safety.global_pause) return <span className="badge bg-amber-100 text-amber-800"><PauseCircle className="h-3.5 w-3.5" />All sending paused</span>
  if (safety.live_mode) return <span className="badge bg-rose-100 text-rose-700"><ShieldAlert className="h-3.5 w-3.5" />Live mode: real LinkedIn actions</span>
  return <span className="badge bg-brand-100 text-brand-800" title="Nothing is sent to LinkedIn. Acceptances and replies are simulated for testing."><ShieldCheck className="h-3.5 w-3.5" />Simulation mode{safety.fast_mode ? ' · fast' : ''}</span>
}

export default function Layout() {
  const { user, workspaces, workspaceId, logout, switchWorkspace, refresh } = useAuth()
  const [counts, setCounts] = useState({})
  const [usage, setUsage] = useState([])
  const [safety, setSafety] = useState(null)
  const [running, setRunning] = useState(false)
  const toast = useToast()
  const nav = useNavigate()
  const ws = workspaces.find((w) => w.id === workspaceId) || workspaces[0]
  const member = user?.role === 'member'
  const loc = useLocation()

  const loadChrome = async () => {
    try {
      const [c, d] = await Promise.all([get('/inbox/counts'), get('/dashboard')])
      setCounts(c)
      setUsage(d.accounts || [])
      setSafety(d.safety || null)
    } catch { /* ignore */ }
  }
  useEffect(() => {
    loadChrome()
    const t = setInterval(loadChrome, 20000)
    window.addEventListener('pl:refresh', loadChrome)
    return () => { clearInterval(t); window.removeEventListener('pl:refresh', loadChrome) }
  }, [])

  const runEngine = async () => {
    setRunning(true)
    try {
      const r = await post('/engine/run', { passes: 2 })
      toast(r.log.length ? `Engine ran: ${r.log.length} updates` : 'Engine ran: nothing due right now', 'info')
      window.dispatchEvent(new Event('pl:refresh'))
    } catch (e) { toast(e.message, 'error') } finally { setRunning(false) }
  }

  const setTheme = async (theme) => { await put('/me', { theme }); refresh() }

  const inv = usage.reduce((a, x) => ({ used: a.used + x.usage.invite.used, limit: a.limit + x.usage.invite.limit }), { used: 0, limit: 0 })
  const msg = usage.reduce((a, x) => ({ used: a.used + x.usage.message.used, limit: a.limit + x.usage.message.limit }), { used: 0, limit: 0 })

  if (member && !memberCanOpen(loc.pathname)) return <Navigate to="/" replace />
  const navItems = NAV.filter((n) => (member ? (n.to ? memberCanOpen(n.to) : n.section === 'Outreach') : (!n.admin || user?.role !== 'member')))

  return (
    <div className="flex h-full">
      <aside className="flex w-60 shrink-0 flex-col bg-ink-900 text-slate-300">
        <div className="flex items-center gap-2.5 px-5 pb-4 pt-5">
          <img src="/logo.svg" alt="" className="h-8 w-8" />
          <div>
            <div className="text-[15px] font-bold leading-tight text-white">Peers Leads</div>
            <div className="text-[11px] text-slate-400">LinkedIn outreach</div>
          </div>
        </div>
        <div className="px-3">
          <Menu align="left" full trigger={
            <button className="flex w-full items-center justify-between rounded-xl bg-ink-800/80 px-3 py-2 text-left text-sm font-semibold text-white hover:bg-ink-800">
              <span className="flex items-center gap-2 truncate"><FolderKanban className="h-4 w-4 text-brand-300" />{ws?.name || 'Workspace'}</span>
              <ChevronDown className="h-4 w-4 text-slate-400" />
            </button>
          }>
            <div className="px-3 pb-1 pt-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">Workspaces</div>
            {workspaces.map((w) => <MenuItem key={w.id} icon={FolderKanban} onClick={() => switchWorkspace(w.id)}><span className={cx('flex-1 truncate', w.id === ws?.id && 'font-semibold text-brand-700 dark:text-brand-300')}>{w.name}</span>{w.id === ws?.id && <Check className="h-4 w-4 text-brand-600" />}</MenuItem>)}
            {!member && <div className="my-1 border-t border-slate-100 dark:border-ink-800" />}
            {!member && <MenuItem icon={Settings} onClick={() => nav('/settings/workspaces')}>Manage workspaces</MenuItem>}
          </Menu>
        </div>
        <nav className="mt-3 flex-1 overflow-y-auto px-3 pb-3 scroll-thin">
          {navItems.map((n, i) => n.section ? (
            <div key={i} className="px-3 pb-1 pt-4 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">{n.section}</div>
          ) : (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cx(
              'mb-0.5 flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition',
              isActive ? 'bg-brand-700/90 text-white shadow-sm' : 'hover:bg-ink-800 hover:text-white')}>
              <n.icon className="h-4 w-4" />
              <span className="flex-1">{n.label}</span>
              {n.badge === 'inbox' && (counts.approve > 0 || counts.linkedin_unread > 0) && (
                <span className="rounded-full bg-amber-400 px-1.5 text-[10px] font-bold text-ink-950">{(counts.linkedin_unread || 0) + (counts.approve || 0)}</span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="space-y-2 border-t border-ink-800 p-3">
          {!member && <NavLink to="/linkedin-accounts" className="block rounded-xl bg-ink-800/70 p-3 hover:bg-ink-800">
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-white"><Gauge className="h-3.5 w-3.5 text-brand-300" />Sent today</div>
            {[['Invitations', inv], ['Messages', msg]].map(([l, v]) => (
              <div key={l} className="mb-1.5">
                <div className="flex justify-between text-[11px] text-slate-400"><span>{l}</span><span className="tabular-nums">{v.used}{v.limit ? `/${v.limit}` : ' · no limit'}</span></div>
                <div className="mt-0.5 h-1 rounded-full bg-ink-950"><div className="h-1 rounded-full bg-brand-400" style={{ width: `${v.limit ? Math.min(100, (v.used / v.limit) * 100) : 0}%` }} /></div>
              </div>
            ))}
          </NavLink>}
          <div className="flex gap-1">
            <NavLink to="/settings" className={({ isActive }) => cx('flex flex-1 items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium hover:bg-ink-800', isActive && 'bg-ink-800 text-white')}><Settings className="h-4 w-4" />Settings</NavLink>
            {!member && <NavLink to="/integrations" className={({ isActive }) => cx('flex flex-1 items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium hover:bg-ink-800', isActive && 'bg-ink-800 text-white')}><Plug className="h-4 w-4" />Integrations</NavLink>}
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white/80 px-6 backdrop-blur dark:border-ink-800 dark:bg-ink-900/80">
          <div className="flex items-center gap-2">
            {!member && <SafetyPill safety={safety} />}
            {!member && safety && !safety.live_mode && <NavLink to="/settings/safety" className="text-xs font-semibold text-slate-500 hover:text-brand-700">Safety settings</NavLink>}
          </div>
          <div className="flex items-center gap-2">
            {!member && <button className="btn-secondary btn-sm" onClick={runEngine} disabled={running} title="Process everything that is due now (the scheduler also does this every minute)">
              {running ? <Spinner className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}Run engine now
            </button>}
            {!member && <AppSwitcher />}
            <Menu trigger={
              <button className="flex items-center gap-2 rounded-xl px-2 py-1 hover:bg-slate-100 dark:hover:bg-ink-800">
                <Avatar name={user?.name || ''} />
                <div className="hidden text-left sm:block">
                  <div className="text-sm font-semibold leading-tight">{user?.name}</div>
                  <div className="text-[11px] capitalize text-slate-500">{user?.role}</div>
                </div>
                <ChevronDown className="h-4 w-4 text-slate-400" />
              </button>
            }>
              <MenuItem icon={Settings} onClick={() => nav('/settings')}>Profile & settings</MenuItem>
              <div className="flex gap-1 px-3 py-2">
                {[['light', Sun], ['dark', Moon], ['system', Monitor]].map(([t, I]) => (
                  <button key={t} onClick={() => setTheme(t)} className={cx('btn-secondary btn-sm flex-1', user?.theme === t && 'border-brand-500 text-brand-700')}><I className="h-3.5 w-3.5" /></button>
                ))}
              </div>
              <MenuItem icon={LogOut} onClick={async () => { await logout(); nav('/login') }} danger>Log out</MenuItem>
            </Menu>
          </div>
        </header>
        {!member && <AccountAlerts />}
        <main className="flex-1 overflow-y-auto px-6 py-6 scroll-thin">
          <Suspense fallback={<Loading />}><Outlet context={{ reloadChrome: loadChrome, safety }} /></Suspense>
        </main>
      </div>
    </div>
  )
}

/** Red banner while a LinkedIn account is signed out; amber note while a fresh sign-in settles. */
function AccountAlerts() {
  const [accounts, setAccounts] = useState([])
  const nav = useNavigate()
  useEffect(() => {
    const load = () => get('/linkedin-accounts').then((a) => setAccounts(Array.isArray(a) ? a : [])).catch(() => {})
    load()
    const t = setInterval(load, 60000)
    return () => clearInterval(t)
  }, [])
  const out = accounts.filter((a) => a.driver === 'browser' && ['signed_out', 'expired'].includes(a.status))
  const cooling = accounts.filter((a) => a.status === 'connected' && a.cooling_minutes > 0)
  if (!out.length && !cooling.length) return null
  return (
    <div className="space-y-px">
      {out.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 bg-rose-600 px-6 py-2 text-sm text-white">
          <AlertTriangle className="h-4 w-4" />
          <span><b>{out.map((a) => a.name).join(', ')}</b> {out.length > 1 ? 'are' : 'is'} signed out of LinkedIn. Campaigns on {out.length > 1 ? 'these accounts' : 'this account'} are waiting and nobody is skipped.</span>
          <button className="ml-auto rounded-lg bg-white px-3 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50" onClick={() => nav('/linkedin-accounts')}>Sign in again</button>
        </div>
      )}
      {cooling.map((a) => (
        <div key={a.id} className="bg-amber-50 px-6 py-1.5 text-xs text-amber-800">
          <b>{a.name}</b> just signed in. To keep the session safe, Peers Leads starts working on LinkedIn in about {a.cooling_minutes} min.
        </div>
      ))}
    </div>
  )
}
