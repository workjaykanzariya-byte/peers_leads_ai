import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { PasswordInput, Spinner } from '../components/ui'

export default function Login() {
  const { user, login } = useAuth()
  const nav = useNavigate()
  const [f, setF] = useState({ email: '', password: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  if (user) return <Navigate to="/" replace />
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setErr('')
    try { await login(f.email, f.password); nav('/') } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  return (
    <div className="grid min-h-full place-items-center bg-ink-950 p-6">
      <form onSubmit={submit} className="card w-full max-w-sm p-7">
        <div className="mb-6 flex items-center gap-2.5">
          <img src="/logo.svg" alt="" className="h-9 w-9" />
          <div><div className="text-lg font-bold">Peers AI</div><div className="text-xs text-slate-500">AI voice and chat agents</div></div>
        </div>
        <p className="mb-4 text-sm text-slate-500">Sign in with your Peers Leads account.</p>
        <label className="label">Email</label>
        <input className="input mb-3" type="email" autoFocus value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        <label className="label">Password</label>
        <PasswordInput value={f.password} onChange={(v) => setF({ ...f, password: v })} placeholder="Your password" />
        {err && <p className="mt-3 text-sm text-rose-600">{err}</p>}
        <button className="btn-primary mt-5 w-full" disabled={busy}>{busy && <Spinner />}Sign in</button>
      </form>
    </div>
  )
}
