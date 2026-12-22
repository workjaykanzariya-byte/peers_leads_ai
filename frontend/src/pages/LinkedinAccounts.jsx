import { useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { Plus, Settings2, Trash2, RefreshCw, LogIn, ShieldCheck, Crown, Clock, Gauge, Info } from 'lucide-react'
import { Linkedin } from '../components/icons'
import { get, post, put, del } from '../lib/api'
import RemoteSignIn, { isRemote } from '../components/RemoteSignIn'
import { Avatar, Badge, Confirm, Drawer, Empty, Field, Loading, Modal, PageHeader, Segmented, StatusBadge, Tabs, Toggle, cx, useAction, useToast } from '../components/ui'

const LIMIT_ROWS = [
  ['invite', 'Connection requests', 'LinkedIn flags accounts that send too many. 15 to 25 a day is a safe range.'],
  ['message', 'Messages', 'Messages to people you are already connected with.'],
  ['visit', 'Profile visits', 'Visits warm people up before you invite them.'],
  ['inmail', 'InMails', 'Needs Premium or Sales Navigator credits.'],
  ['like', 'Post likes', ''],
  ['follow', 'Follows', ''],
]
const DAYS = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [7, 'Sun']] // ISO weekday numbers, same as the engine
const TIMEZONES = ['Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Australia/Sydney', 'UTC']

function UsageBar({ used, limit }) {
  const pct = limit ? Math.min(100, (used / limit) * 100) : 0
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100 dark:bg-ink-800"><div className={cx('h-full rounded-full', pct >= 100 ? 'bg-rose-500' : 'bg-brand-500')} style={{ width: `${pct}%` }} /></div>
      <span className="text-xs tabular-nums text-slate-500">{used}{limit ? `/${limit}` : ' · no limit'}</span>
    </div>
  )
}

function AccountSettings({ account, kbs, max, onSaved, onClose }) {
  const [a, setA] = useState(account)
  const [tab, setTab] = useState('limits')
  const [waiting, setWaiting] = useState(false)
  const [remoteView, setRemoteView] = useState(false)
  const [run, busy] = useAction()
  const toast = useToast()
  useEffect(() => setA(account), [account])
  const lim = { ...a.effective_limits, ...(a.limits || {}) }
  const hours = { ...a.effective_hours, ...(a.working_hours || {}) }
  const setLim = (k, v) => setA({ ...a, limits: { ...lim, [k]: v } })
  const setHours = (patch) => setA({ ...a, working_hours: { ...hours, ...patch } })
  const save = async () => {
    const r = await run(() => put(`/linkedin-accounts/${a.id}`, { name: a.name, headline: a.headline, profile_url: a.profile_url || null, timezone: a.timezone, knowledge_base_id: a.knowledge_base_id || null, is_premium: !!a.is_premium, has_sales_navigator: !!a.has_sales_navigator, limits: lim, working_hours: hours, status: a.status }), 'Account saved')
    if (r) onSaved(r)
  }
  return (
    <div>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'limits', label: 'Limits' }, { value: 'hours', label: 'Working hours' }, { value: 'profile', label: 'Profile' }, { value: 'connection', label: 'Connection' }]} />
      <div className="space-y-4 py-4">
        {tab === 'limits' && <>
          <div className="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-ink-800 dark:text-amber-100"><ShieldCheck className="h-4 w-4 shrink-0" />No limits on our side: invitations, messages and visits go out as fast as the browser can, any day and any time. LinkedIn may still restrict the account if it sees too much activity.</div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Withdraw pending invites after (days)"><input type="number" min={1} className="input" value={lim.withdraw_after_days} onChange={(e) => setLim('withdraw_after_days', Number(e.target.value))} /></Field>
          </div>
        </>}
        {tab === 'hours' && <>
          <p className="text-sm text-slate-500">Working hours are switched off: the engine runs any day, any time. These settings are kept only for reference.</p>
          <Field label="Time zone"><select className="input" value={a.timezone || 'Asia/Kolkata'} onChange={(e) => setA({ ...a, timezone: e.target.value })}>{[...new Set([a.timezone, ...TIMEZONES].filter(Boolean))].map((t) => <option key={t}>{t}</option>)}</select></Field>
          <Field label="Days">
            <div className="flex flex-wrap gap-1.5">{DAYS.map(([i, d]) => <button key={d} onClick={() => setHours({ days: hours.days.includes(i) ? hours.days.filter((x) => x !== i) : [...hours.days, i].sort() })} className={cx('h-9 w-12 rounded-lg border text-xs font-semibold', hours.days.includes(i) ? 'border-brand-500 bg-brand-600 text-white' : 'border-slate-200 dark:border-ink-800')}>{d}</button>)}</div>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start"><input type="time" className="input" value={hours.start} onChange={(e) => setHours({ start: e.target.value })} /></Field>
            <Field label="End"><input type="time" className="input" value={hours.end} onChange={(e) => setHours({ end: e.target.value })} /></Field>
          </div>
          <div className="text-xs text-slate-500">Right now this account is {a.in_working_hours ? <b className="text-green-700">inside</b> : <b className="text-amber-700">outside</b>} working hours.</div>
        </>}
        {tab === 'profile' && <>
          <Field label="Name"><input className="input" value={a.name || ''} onChange={(e) => setA({ ...a, name: e.target.value })} /></Field>
          <Field label="Headline"><input className="input" value={a.headline || ''} onChange={(e) => setA({ ...a, headline: e.target.value })} /></Field>
          <Field label="LinkedIn profile URL"><input className="input" value={a.profile_url || ''} onChange={(e) => setA({ ...a, profile_url: e.target.value })} placeholder="https://www.linkedin.com/in/…" /></Field>
          <Field label="Knowledge base used for AI replies" hint="The AI uses this to answer leads who reply to this account."><select className="input" value={a.knowledge_base_id || ''} onChange={(e) => setA({ ...a, knowledge_base_id: e.target.value ? Number(e.target.value) : null })}><option value="">None</option>{kbs.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></Field>
          <Toggle checked={!!a.is_premium} onChange={(v) => setA({ ...a, is_premium: v })} label="LinkedIn Premium" description="Allows InMail and longer invitation notes." />
          <Toggle checked={!!a.has_sales_navigator} onChange={(v) => setA({ ...a, has_sales_navigator: v })} label="Sales Navigator" description="Allows importing from Sales Navigator searches." />
          <Toggle checked={a.status !== 'paused'} onChange={(v) => setA({ ...a, status: v ? 'connected' : 'paused' })} label="Account active" description="Paused accounts take no actions in any campaign." />
        </>}
        {tab === 'connection' && <div className="space-y-3 text-sm">
          <div className="flex items-center gap-2">Driver: <Badge color={a.driver === 'browser' ? 'blue' : 'teal'}>{a.driver === 'browser' ? 'Real browser' : 'Simulated'}</Badge> Status: <StatusBadge status={a.status} /></div>
          {a.driver === 'browser' ? <>
            <div className="space-y-2 text-slate-500"><p>You sign in to LinkedIn <b>once</b>, yourself, in the window that opens. When LinkedIn shows your feed, the window closes by itself and this account turns <b>Connected</b>. The session is saved {isRemote() ? 'on the Peers Leads server' : 'on this computer'}, so you don't need to sign in again unless LinkedIn logs you out (for example after a password change or a security check). Peers Leads never sees or stores your password.</p><p>Real actions only happen when Live mode is on in Settings → Safety, and {isRemote() ? 'they run on the server around the clock.' : 'only while this computer is on and Peers Leads is running.'}</p></div>
            <div className="flex gap-2">
              <button className="btn-secondary" disabled={busy || waiting} onClick={async () => {
                const remote = isRemote()
                const r = await run(() => post(`/linkedin-accounts/${a.id}/reconnect`, { open_login: true, remote }))
                if (!r) return
                if (r.ok === false) { toast(r.error || 'Could not open the sign-in window', 'error'); return }
                if (remote) setRemoteView(r.view_token || true)
                else if (r.message) toast('Sign-in window opened. Sign in to LinkedIn there; it closes by itself when done.', 'info')
                setWaiting(true)
                const until = Date.now() + 10 * 60 * 1000
                const tick = async () => {
                  const fresh = await get(`/linkedin-accounts/${a.id}`).catch(() => null)
                  if (fresh?.status === 'connected') { setWaiting(false); setRemoteView(false); toast('LinkedIn is connected'); onSaved(fresh); return }
                  if (Date.now() < until) setTimeout(tick, 4000); else setWaiting(false)
                }
                setTimeout(tick, 4000)
              }}><LogIn className="h-4 w-4" />{waiting ? 'Waiting for you to sign in…' : 'Open sign-in window'}</button>
              <button className="btn-secondary" disabled={busy} onClick={async () => { const r = await run(() => post(`/linkedin-accounts/${a.id}/reconnect`)); if (r) { toast(r.ok ? 'Session is signed in' : `Not signed in${r.error ? `: ${r.error}` : ''}`, r.ok ? 'success' : 'error'); onSaved({ ...a, status: r.status }) } }}><RefreshCw className="h-4 w-4" />Check session</button>
            </div>
            {remoteView && <RemoteSignIn accountId={a.id} token={typeof remoteView === 'string' ? remoteView : null} onClosed={() => setRemoteView(false)} />}
          </> : <p className="text-slate-500">This account is simulated. It never touches LinkedIn. Acceptances and replies are generated so you can test campaigns, limits and the inbox safely.</p>}
        </div>}
      </div>
      <div className="sticky bottom-0 -mx-5 -mb-5 flex justify-end gap-2 border-t border-slate-100 bg-white px-5 py-3 dark:border-ink-800 dark:bg-ink-900">
        <button className="btn-secondary" onClick={onClose}>Close</button>
        <button className="btn-primary" disabled={busy} onClick={save}>Save changes</button>
      </div>
    </div>
  )
}

export default function LinkedinAccounts() {
  const { safety, reloadChrome } = useOutletContext() || {}
  const [rows, setRows] = useState(null)
  const [kbs, setKbs] = useState([])
  const [max, setMax] = useState({})
  const [add, setAdd] = useState(null)
  const [edit, setEdit] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const [run, busy] = useAction()
  const load = async () => setRows(await get('/linkedin-accounts'))
  useEffect(() => { load(); get('/knowledge-bases').then(setKbs); get('/settings').then((s) => setMax(s.limits_max)) }, [])

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title="LinkedIn accounts" subtitle="The LinkedIn profiles that send your campaigns. Each has its own daily limits and working hours." icon={Linkedin}
        actions={<button className="btn-primary" onClick={() => setAdd({ name: '', headline: '', profile_url: '', driver: 'simulated', timezone: 'Asia/Kolkata', knowledge_base_id: kbs[0]?.id || '', is_premium: false, has_sales_navigator: false })}><Plus className="h-4 w-4" />Add account</button>} />
      {!safety?.live_mode && <div className="mb-4 flex gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm text-brand-900 dark:border-ink-800 dark:bg-ink-900 dark:text-brand-100"><Info className="h-4 w-4 shrink-0 translate-y-0.5" />Simulation mode is on, so no account sends anything to LinkedIn. Automating LinkedIn is against its user agreement and can get an account restricted, so keep limits low when you go live.</div>}
      <div className="card overflow-x-auto">
        {!rows ? <Loading /> : rows.length === 0 ? <Empty icon={Linkedin} title="No LinkedIn accounts yet" text="Add a simulated account to try everything safely, or a real browser account for Live mode." /> : (
          <table className="table">
            <thead><tr><th>Account</th><th>Status</th><th>Today</th><th>This month</th><th>Accepted</th><th>Replies</th><th>Campaigns</th><th>Hours</th><th className="text-right">Actions</th></tr></thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id}>
                  <td><div className="flex items-center gap-2.5"><Avatar name={a.name} /><div className="min-w-0"><div className="flex items-center gap-1 font-semibold">{a.name}{a.is_premium && <Crown className="h-3.5 w-3.5 text-amber-500" title="Premium" />}</div><div className="max-w-56 truncate text-xs text-slate-500">{a.headline || (a.driver === 'browser' ? 'Real browser session' : 'Simulated account')}</div></div></div></td>
                  <td><div className="flex flex-col gap-1"><StatusBadge status={a.status} /><span className="text-[10px] text-slate-400">{a.driver === 'browser' ? (a.live ? 'Live' : 'Browser · sim until Live') : 'Simulated'}</span></div></td>
                  <td><div className="space-y-1"><div className="flex items-center gap-1 text-[10px] text-slate-400">Invites <UsageBar {...a.usage.invite} /></div><div className="flex items-center gap-1 text-[10px] text-slate-400">Msgs <UsageBar {...a.usage.message} /></div></div></td>
                  <td className="tabular-nums">{a.stats.invitations} invites<div className="text-xs text-slate-500">{a.stats.messages} messages</div></td>
                  <td className="tabular-nums">{a.stats.accepted}<div className="text-xs text-slate-500">{a.stats.invitations ? Math.round((a.stats.accepted / a.stats.invitations) * 100) : 0}% · {a.stats.pending} pending</div></td>
                  <td className="tabular-nums">{a.stats.replies}</td>
                  <td className="tabular-nums">{a.stats.campaigns_running} running</td>
                  <td><div className="flex items-center gap-1 text-xs"><Clock className={cx('h-3.5 w-3.5', a.in_working_hours ? 'text-green-600' : 'text-slate-400')} />{a.effective_hours.start}–{a.effective_hours.end}</div><div className="text-[10px] text-slate-400">{a.timezone}</div></td>
                  <td className="whitespace-nowrap text-right">
                    <button className="btn-ghost btn-sm" title="Settings and limits" onClick={() => setEdit(a)}><Settings2 className="h-4 w-4" /></button>
                    {['expired', 'signed_out'].includes(a.status) && <button className="btn-ghost btn-sm" title="Reconnect" onClick={async () => { await run(() => post(`/linkedin-accounts/${a.id}/reconnect`), 'Checked'); load() }}><RefreshCw className="h-4 w-4" /></button>}
                    <button className="btn-ghost btn-sm text-red-600" title="Remove" onClick={() => setConfirm(a)}><Trash2 className="h-4 w-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Modal open={!!add} onClose={() => setAdd(null)} title="Add a LinkedIn account" footer={<button className="btn-primary" disabled={busy || !add?.name} onClick={async () => {
        const r = await run(() => post('/linkedin-accounts', { ...add, profile_url: add.profile_url || null, knowledge_base_id: add.knowledge_base_id || null }), 'Account added')
        if (r) { setAdd(null); await load(); reloadChrome?.(); setEdit(r) }
      }}>Add account</button>}>
        {add && <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {[['simulated', 'Simulated', 'Safe testing. Nothing is sent to LinkedIn.', ShieldCheck], ['browser', 'Real browser', 'Signs in through its own browser window. Sends only in Live mode.', Gauge]].map(([v, l, d, I]) => (
              <button key={v} onClick={() => setAdd({ ...add, driver: v })} className={cx('rounded-xl border p-3 text-left', add.driver === v ? 'border-brand-500 bg-brand-50 dark:bg-ink-800' : 'border-slate-200 dark:border-ink-800')}><I className="mb-1 h-5 w-5 text-brand-700" /><div className="text-sm font-bold">{l}</div><div className="text-xs text-slate-500">{d}</div></button>
            ))}
          </div>
          <Field label="Name"><input className="input" autoFocus placeholder="e.g. Jay Kanzariya" value={add.name} onChange={(e) => setAdd({ ...add, name: e.target.value })} /></Field>
          <Field label="Headline (optional)"><input className="input" value={add.headline} onChange={(e) => setAdd({ ...add, headline: e.target.value })} /></Field>
          <Field label="LinkedIn profile URL (optional)"><input className="input" placeholder="https://www.linkedin.com/in/…" value={add.profile_url} onChange={(e) => setAdd({ ...add, profile_url: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Time zone"><select className="input" value={add.timezone} onChange={(e) => setAdd({ ...add, timezone: e.target.value })}>{TIMEZONES.map((t) => <option key={t}>{t}</option>)}</select></Field>
            <Field label="Knowledge base"><select className="input" value={add.knowledge_base_id} onChange={(e) => setAdd({ ...add, knowledge_base_id: e.target.value })}><option value="">None</option>{kbs.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></Field>
          </div>
          {add.driver === 'browser' && <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-900/20 dark:text-amber-200">After adding, open the account's Connection tab and press "Open sign-in window". You type your LinkedIn password into LinkedIn yourself; Peers Leads never stores it.</p>}
        </div>}
      </Modal>
      <Drawer open={!!edit} onClose={() => setEdit(null)} title={edit ? `${edit.name} · settings` : ''} width="max-w-2xl">
        {edit && <AccountSettings account={edit} kbs={kbs} max={max} onClose={() => setEdit(null)} onSaved={(r) => { setEdit(r); load(); reloadChrome?.() }} />}
      </Drawer>
      <Confirm open={!!confirm} danger title={`Remove ${confirm?.name}?`} text="Its campaigns stop sending. Contacts and conversations stay." confirmLabel="Remove" busy={busy} onClose={() => setConfirm(null)} onConfirm={async () => { await run(() => del(`/linkedin-accounts/${confirm.id}`), 'Account removed'); setConfirm(null); load(); reloadChrome?.() }} />
    </div>
  )
}
