import { useEffect, useState } from 'react'
import { Grip, Bot, ArrowUpRight } from 'lucide-react'
import { Linkedin } from './icons'
import { auth } from '../lib/api'

// Peers apps. Peers AI address can be set with VITE_PEERS_AI_URL when deployed.
const APPS = [
  { key: 'leads', name: 'Peers Leads', about: 'LinkedIn outreach', icon: Linkedin },
  { key: 'ai', name: 'Peers AI', about: 'AI voice and chat agents', icon: Bot, url: import.meta.env.VITE_PEERS_AI_URL || 'http://127.0.0.1:5181' },
]

/** Grid button at the top right: open another Peers app with the same sign-in. Self-contained, changes nothing else. */
export default function AppSwitcher() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const h = () => setOpen(false)
    setTimeout(() => window.addEventListener('click', h), 0)
    return () => window.removeEventListener('click', h)
  }, [open])
  const go = (a) => { window.location.href = `${a.url}/#token=${encodeURIComponent(auth.token || '')}&ws=${auth.workspace || ''}` }
  return (
    <div className="relative">
      <button className="grid h-9 w-9 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-ink-800" title="Peers apps" onClick={() => setOpen(!open)}>
        <Grip className="h-5 w-5" />
      </button>
      {open && (
        <div className="card absolute right-0 z-40 mt-2 w-72 p-3 shadow-xl" onClick={(e) => e.stopPropagation()}>
          <div className="px-1 pb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Peers apps</div>
          <div className="grid grid-cols-2 gap-2">
            {APPS.map((a) => {
              const here = a.key === 'leads'
              return (
                <button key={a.key} onClick={() => (here ? setOpen(false) : go(a))}
                  className={`flex flex-col items-center gap-1.5 rounded-xl border p-3 text-center transition ${here ? 'border-brand-300 bg-brand-50 dark:border-brand-800 dark:bg-brand-900/30' : 'border-slate-200 hover:border-brand-300 hover:bg-slate-50 dark:border-ink-800 dark:hover:bg-ink-800'}`}>
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-ink-900 text-brand-300"><a.icon className="h-5 w-5" /></span>
                  <span className="text-sm font-semibold">{a.name}</span>
                  <span className="text-[11px] leading-tight text-slate-500">{here ? 'You are here' : a.about}</span>
                  {!here && <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
