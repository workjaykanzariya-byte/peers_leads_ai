import { useEffect, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { ShieldCheck, Sparkles, Users, Send } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { get } from '../lib/api'
import { Spinner } from '../components/ui'

export default function Login() {
  const { user, login, setup } = useAuth()
  const nav = useNavigate()
  const [needsSetup, setNeedsSetup] = useState(null)
  const [f, setF] = useState({ email: '', password: '', first_name: '', last_name: '', company: 'Peers Global' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { get('/setup-status').then((r) => setNeedsSetup(r.needs_setup)).catch(() => setNeedsSetup(false)) }, [])
  if (user) return <Navigate to="/" replace />

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setErr('')
    try {
      if (needsSetup) await setup(f)
      else await login(f.email, f.password)
      nav('/')
    } catch (e2) { setErr(e2.message) } finally { setBusy(false) }
  }
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  return (
    <div className="grid min-h-full lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-ink-900 p-12 text-white lg:flex">
        <div className="flex items-center gap-3"><img src="/logo.svg" className="h-10 w-10" alt="" /><span className="text-xl font-bold">Peers Leads</span></div>
        <div>
          <h2 className="max-w-md text-3xl font-bold leading-tight">Find business owners on LinkedIn, start conversations, and never lose a follow-up.</h2>
          <ul className="mt-8 space-y-4 text-slate-300">
            <li className="flex gap-3"><Users className="h-5 w-5 text-brand-300" />Import and score prospects against your ideal customer</li>
            <li className="flex gap-3"><Send className="h-5 w-5 text-brand-300" />Sequences with visits, invitations, messages and follow-ups</li>
            <li className="flex gap-3"><Sparkles className="h-5 w-5 text-brand-300" />AI reply drafts from your knowledge base, approved by you</li>
            <li className="flex gap-3"><ShieldCheck className="h-5 w-5 text-brand-300" />Safe daily limits, working hours, and Simulation mode by default</li>
          </ul>
        </div>
        <p className="text-xs text-slate-500">Internal tool · Peers Global</p>
      </div>
      <div className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="card w-full max-w-sm p-7">
          <h1 className="text-xl font-bold">{needsSetup ? 'Create the owner account' : 'Sign in'}</h1>
          <p className="mt-1 text-sm text-slate-500">{needsSetup ? 'First run. This account owns Peers Leads and can add teammates later.' : 'Welcome back to Peers Leads.'}</p>
          {needsSetup === null ? <div className="py-8 text-center"><Spinner /></div> : (
            <div className="mt-6 space-y-3">
              {needsSetup && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div><label className="label">First name</label><input className="input" value={f.first_name} onChange={set('first_name')} required /></div>
                    <div><label className="label">Last name</label><input className="input" value={f.last_name} onChange={set('last_name')} /></div>
                  </div>
                  <div><label className="label">Company</label><input className="input" value={f.company} onChange={set('company')} /></div>
                </>
              )}
              <div><label className="label">Email</label><input className="input" type="email" value={f.email} onChange={set('email')} required autoFocus /></div>
              <div><label className="label">Password</label><input className="input" type="password" value={f.password} onChange={set('password')} required minLength={needsSetup ? 8 : 1} /></div>
              {err && <p className="text-sm text-rose-600">{err}</p>}
              <button className="btn-primary w-full" disabled={busy}>{busy && <Spinner />}{needsSetup ? 'Create account' : 'Sign in'}</button>
            </div>
          )}
        </form>
      </div>
    </div>
  )
}
