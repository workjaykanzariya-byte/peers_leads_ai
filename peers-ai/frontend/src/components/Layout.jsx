import { Suspense } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  Sparkles, Bot, BookOpen, Phone, PhoneOutgoing, History, MessagesSquare, Users, BarChart3, Activity, ClipboardCheck, Settings, LogOut, ChevronDown, Check, FolderKanban, Sun, Moon, Monitor, Smartphone, Megaphone, ListChecks,
} from 'lucide-react'
import { useAuth } from '../lib/auth'
import { Avatar, Loading, Menu, MenuItem, cx } from './ui'
import AppSwitcher from './AppSwitcher'

const NAV = [
  { to: '/', label: 'Build with AI', icon: Sparkles, end: true },
  { section: 'Build' },
  { to: '/agents', label: 'Agents', icon: Bot },
  { to: '/knowledge-base', label: 'Knowledge base', icon: BookOpen },
  { section: 'Call' },
  { to: '/campaigns', label: 'Campaigns', icon: Megaphone },
  { to: '/phone-link', label: 'Phone Link', icon: Smartphone },
  { section: 'People' },
  { to: '/leads', label: 'Leads', icon: Users },
  { to: '/lists', label: 'Lists', icon: ListChecks },
  { section: 'Monitor' },
  { to: '/calls', label: 'Call history', icon: History },
  { to: '/chats', label: 'Chat history', icon: MessagesSquare },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/live', label: 'Live calls', icon: Activity },
  { to: '/quality', label: 'Call quality', icon: ClipboardCheck },
  { section: 'Calling providers' },
  { to: '/phone-numbers', label: 'Phone numbers', icon: Phone },
  { to: '/dialer', label: 'Dialer', icon: PhoneOutgoing },
]

export default function Layout() {
  const { user, workspaces, workspaceId, logout, switchWorkspace } = useAuth()
  const nav = useNavigate()
  const ws = workspaces.find((w) => w.id === workspaceId) || workspaces[0]
  const setTheme = (t) => { document.documentElement.classList.toggle('dark', t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)); localStorage.setItem('pai_theme', t) }

  return (
    <div className="flex h-full">
      <aside className="flex w-60 shrink-0 flex-col bg-ink-900 text-slate-300">
        <div className="flex items-center gap-2.5 px-5 pb-4 pt-5">
          <img src="/logo.svg" alt="" className="h-8 w-8" />
          <div>
            <div className="text-[15px] font-bold leading-tight text-white">Peers AI</div>
            <div className="text-[11px] text-slate-400">Voice and chat agents</div>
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
          </Menu>
        </div>
        <nav className="mt-3 flex-1 overflow-y-auto px-3 pb-3 scroll-thin">
          {NAV.map((n, i) => n.section ? (
            <div key={i} className="px-3 pb-1 pt-4 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">{n.section}</div>
          ) : (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cx('mb-0.5 flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition', isActive ? 'bg-brand-700/90 text-white shadow-sm' : 'hover:bg-ink-800 hover:text-white')}>
              <n.icon className="h-4 w-4" /><span className="flex-1">{n.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-ink-800 p-3">
          <NavLink to="/settings" className={({ isActive }) => cx('flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium hover:bg-ink-800', isActive && 'bg-ink-800 text-white')}><Settings className="h-4 w-4" />Settings</NavLink>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-end gap-2 border-b border-slate-200 bg-white/80 px-6 backdrop-blur dark:border-ink-800 dark:bg-ink-900/80">
          <AppSwitcher current="ai" />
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
            <MenuItem icon={Settings} onClick={() => nav('/settings')}>Settings</MenuItem>
            <div className="flex gap-1 px-3 py-2">
              {[['light', Sun], ['dark', Moon], ['system', Monitor]].map(([t, I]) => <button key={t} onClick={() => setTheme(t)} className="btn-secondary btn-sm flex-1"><I className="h-3.5 w-3.5" /></button>)}
            </div>
            <MenuItem icon={LogOut} onClick={async () => { await logout(); nav('/login') }} danger>Log out</MenuItem>
          </Menu>
        </header>
        <main className="flex-1 overflow-y-auto px-6 py-6 scroll-thin">
          <Suspense fallback={<Loading />}><Outlet /></Suspense>
        </main>
      </div>
    </div>
  )
}
