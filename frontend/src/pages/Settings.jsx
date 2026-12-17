import { useEffect, useState } from 'react'
import { useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { UserRound, FolderKanban, Users, FileText, Target, ShieldCheck, Bot, KeyRound, Plus, Trash2, Pencil, Copy, Lock, Sun, Moon, Monitor, AlertTriangle, CheckCircle2, XCircle, Search } from 'lucide-react'
import { get, post, put, del, fmtDate, timeAgo } from '../lib/api'
import { useAuth } from '../lib/auth'
import { Badge, Confirm, Empty, Field, Loading, Modal, PageHeader, PasswordInput, Segmented, Toggle, cx, label, useAction, useToast } from '../components/ui'
import { StepList } from '../components/SequenceEditor'

const SECTIONS = [
  ['profile', 'Profile', UserRound], ['workspaces', 'Workspaces', FolderKanban], ['team', 'Team and access', Users],
  ['templates', 'Templates', FileText], ['icp', 'Ideal customer (ICP)', Target], ['safety', 'Safety and sending', ShieldCheck],
  ['ai', 'AI assistant', Bot], ['api', 'API tokens', KeyRound],
]

/* ---------- Profile ---------- */
function Profile() {
  const { user, refresh } = useAuth()
  const [f, setF] = useState({ first_name: user.first_name || '', last_name: user.last_name || '', phone: user.phone || '' })
  const [pw, setPw] = useState({ current_password: '', password: '' })
  const [run, busy] = useAction()
  const theme = async (t) => { await run(() => put('/me', { theme: t })); refresh() }
  return (
    <div className="space-y-5">
      <div className="card space-y-4 p-5">
        <div className="font-bold">Your details</div>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="First name"><input className="input" value={f.first_name} onChange={(e) => setF({ ...f, first_name: e.target.value })} /></Field>
          <Field label="Last name"><input className="input" value={f.last_name} onChange={(e) => setF({ ...f, last_name: e.target.value })} /></Field>
          <Field label="Email"><input className="input" value={user.email} disabled /></Field>
          <Field label="Phone"><input className="input" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        </div>
        <div className="flex justify-end"><button className="btn-primary" disabled={busy} onClick={async () => { await run(() => put('/me', f), 'Profile saved'); refresh() }}>Save</button></div>
      </div>
      <div className="card p-5">
        <div className="mb-3 font-bold">Appearance</div>
        <div className="grid max-w-md grid-cols-3 gap-2">{[['light', 'Light', Sun], ['dark', 'Dark', Moon], ['system', 'System', Monitor]].map(([v, l, I]) => <button key={v} onClick={() => theme(v)} className={cx('flex flex-col items-center gap-1 rounded-xl border p-3 text-sm font-semibold', (user.theme || 'light') === v ? 'border-brand-500 bg-brand-50 text-brand-800 dark:bg-ink-800' : 'border-slate-200 dark:border-ink-800')}><I className="h-5 w-5" />{l}</button>)}</div>
      </div>
      <div className="card space-y-4 p-5">
        <div className="font-bold">Change password</div>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Current password"><input type="password" autoComplete="current-password" className="input" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} /></Field>
          <Field label="New password" hint="At least 8 characters."><input type="password" autoComplete="new-password" className="input" value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} /></Field>
        </div>
        <div className="flex justify-end"><button className="btn-primary" disabled={busy || !pw.current_password || pw.password.length < 8} onClick={async () => { await run(() => put('/me/password', pw), 'Password changed'); setPw({ current_password: '', password: '' }) }}>Change password</button></div>
      </div>
    </div>
  )
}

/* ---------- Workspaces ---------- */
function Workspaces({ admin }) {
  const { workspaceId, switchWorkspace } = useAuth()
  const [rows, setRows] = useState(null)
  const [edit, setEdit] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const [run, busy] = useAction()
  const load = async () => setRows(await get('/workspaces'))
  useEffect(() => { load() }, [])
  return (
    <div>
      <div className="mb-3 flex items-center justify-between"><p className="text-sm text-slate-500">Workspaces keep accounts, contacts and campaigns apart, e.g. one per team or region.</p>{admin && <button className="btn-primary" onClick={() => setEdit({ name: '', description: '' })}><Plus className="h-4 w-4" />New workspace</button>}</div>
      <div className="card overflow-hidden">
        {!rows ? <Loading /> : (
          <table className="table">
            <thead><tr><th>Workspace</th><th>Members</th><th>LinkedIn accounts</th><th>Campaigns</th><th>Contacts</th><th /></tr></thead>
            <tbody>{rows.map((w) => (
              <tr key={w.id}>
                <td><div className="font-semibold">{w.name} {w.id === workspaceId && <Badge color="teal">Current</Badge>}</div><div className="text-xs text-slate-500">{w.description}</div></td>
                <td>{w.users_count}</td><td>{w.linkedin_accounts}</td><td>{w.campaigns}</td><td>{w.contacts}</td>
                <td className="whitespace-nowrap text-right">
                  {w.id !== workspaceId && <button className="btn-secondary btn-sm" onClick={() => switchWorkspace(w.id)}>Switch</button>}
                  {admin && <button className="btn-ghost btn-sm" onClick={() => setEdit(w)}><Pencil className="h-4 w-4" /></button>}
                  {admin && rows.length > 1 && <button className="btn-ghost btn-sm text-red-600" onClick={() => setConfirm(w)}><Trash2 className="h-4 w-4" /></button>}
                </td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit workspace' : 'New workspace'} size="sm" footer={<button className="btn-primary" disabled={busy || !edit?.name} onClick={async () => { if (edit.id) await run(() => put(`/workspaces/${edit.id}`, edit), 'Saved'); else await run(() => post('/workspaces', edit), 'Workspace created'); setEdit(null); load() }}>Save</button>}>
        {edit && <div className="space-y-3"><Field label="Name"><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field><Field label="Description"><input className="input" value={edit.description || ''} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field></div>}
      </Modal>
      <Confirm open={!!confirm} danger title={`Delete ${confirm?.name}?`} text="This permanently deletes its accounts, contacts, campaigns and conversations." confirmLabel="Delete workspace" busy={busy} onClose={() => setConfirm(null)} onConfirm={async () => { await run(() => del(`/workspaces/${confirm.id}`), 'Workspace deleted'); setConfirm(null); if (confirm.id === workspaceId) switchWorkspace(rows.find((w) => w.id !== confirm.id).id); else load() }} />
    </div>
  )
}

/* ---------- Team ---------- */
const MATRIX = [
  ['See and answer the leads assigned to them (contacts, inbox, pipeline, reminders)', true, true, true],
  ['See every lead and chat, and assign leads (Sales team page)', true, true, false],
  ['Run campaigns, add LinkedIn and email accounts', true, true, false],
  ['Invite and remove team members', true, true, false],
  ['Create workspaces, change company settings', true, true, false],
  ['Turn Live mode on or off', true, false, false],
]
function Team({ admin }) {
  const { user } = useAuth()
  const [rows, setRows] = useState(null)
  const [wss, setWss] = useState([])
  const [invite, setInvite] = useState(null)
  const [created, setCreated] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const [run, busy] = useAction()
  const load = async () => setRows(await get('/users'))
  useEffect(() => { load(); get('/workspaces').then(setWss) }, [])
  const visible = (rows || []).filter((u) => !u.email.endsWith('@peersleads.test'))
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between"><p className="text-sm text-slate-500">People in your company who can use Peers Leads.</p>{admin && <button className="btn-primary" onClick={() => setInvite({ first_name: '', last_name: '', email: '', phone: '', password: '', role: 'member', workspace_ids: wss.map((w) => w.id) })}><Plus className="h-4 w-4" />Add member</button>}</div>
      <div className="card overflow-hidden">
        {!rows ? <Loading /> : (
          <table className="table">
            <thead><tr><th>Name</th><th>Role</th><th>Workspaces</th><th>Status</th><th /></tr></thead>
            <tbody>{visible.map((u) => (
              <tr key={u.id}>
                <td><div className="font-semibold">{u.name}{u.id === user.id && <span className="text-xs text-slate-400"> (you)</span>}</div><div className="text-xs text-slate-500">{u.email}</div></td>
                <td>{u.role === 'owner' || !admin || u.id === user.id ? <Badge color={u.role === 'owner' ? 'violet' : u.role === 'admin' ? 'blue' : 'gray'}>{label(u.role)}</Badge> : <select className="input w-32" value={u.role} onChange={async (e) => { await run(() => put(`/users/${u.id}`, { role: e.target.value }), 'Role changed'); load() }}><option value="admin">Admin</option><option value="member">Member</option></select>}</td>
                <td className="text-xs">{u.role === 'owner' ? 'All' : (u.workspaces || []).map((w) => w.name).join(', ') || '—'}</td>
                <td>{u.role === 'owner' || !admin ? <Badge color={u.active !== false ? 'green' : 'gray'}>{u.active !== false ? 'Active' : 'Disabled'}</Badge> : <Toggle checked={u.active !== false} onChange={async (v) => { await run(() => put(`/users/${u.id}`, { active: v }), v ? 'Enabled' : 'Disabled'); load() }} />}</td>
                <td className="text-right">{admin && u.role !== 'owner' && u.id !== user.id && <button className="btn-ghost btn-sm text-red-600" onClick={() => setConfirm(u)}><Trash2 className="h-4 w-4" /></button>}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
      <div className="card overflow-hidden">
        <div className="px-4 pt-4 font-bold">What each role can do</div>
        <table className="table mt-2"><thead><tr><th>Permission</th><th className="text-center">Owner</th><th className="text-center">Admin</th><th className="text-center">Member</th></tr></thead>
          <tbody>{MATRIX.map(([p, ...r]) => <tr key={p}><td>{p}</td>{r.map((ok, i) => <td key={i} className="text-center">{ok ? <CheckCircle2 className="mx-auto h-4 w-4 text-green-600" /> : <XCircle className="mx-auto h-4 w-4 text-slate-300" />}</td>)}</tr>)}</tbody>
        </table>
      </div>
      <Modal open={!!invite} onClose={() => setInvite(null)} title="Add a team member" footer={<button className="btn-primary" disabled={busy || !invite?.first_name || !invite?.email || (invite?.password && invite.password.length < 8)} onClick={async () => { const r = await run(() => post('/users', { ...invite, password: invite.password || undefined })); if (r) { setInvite(null); setCreated({ ...r, typed: invite.password }); load() } }}>Add member</button>}>
        {invite && <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3"><Field label="First name"><input className="input" value={invite.first_name} onChange={(e) => setInvite({ ...invite, first_name: e.target.value })} /></Field><Field label="Last name"><input className="input" value={invite.last_name} onChange={(e) => setInvite({ ...invite, last_name: e.target.value })} /></Field></div>
          <div className="grid grid-cols-2 gap-3">
          <Field label="Email (used to sign in)"><input className="input" type="email" value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} /></Field>
            <Field label="Mobile"><input className="input" type="tel" value={invite.phone || ''} onChange={(e) => setInvite({ ...invite, phone: e.target.value })} /></Field>
          </div>
          <Field label="Password" hint="At least 8 characters. Leave empty and one is made for you."><PasswordInput value={invite.password} onChange={(pw) => setInvite({ ...invite, password: pw })} /></Field>
          <Field label="Role"><Segmented value={invite.role} onChange={(v) => setInvite({ ...invite, role: v })} options={[{ value: 'member', label: 'Member' }, { value: 'admin', label: 'Admin' }]} /></Field>
          <Field label="Workspaces"><div className="flex flex-wrap gap-3">{wss.map((w) => <label key={w.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={invite.workspace_ids.includes(w.id)} onChange={() => setInvite({ ...invite, workspace_ids: invite.workspace_ids.includes(w.id) ? invite.workspace_ids.filter((x) => x !== w.id) : [...invite.workspace_ids, w.id] })} />{w.name}</label>)}</div></Field>
        </div>}
      </Modal>
      <Modal open={!!created} onClose={() => setCreated(null)} title="Member added" size="sm" footer={<button className="btn-primary" onClick={() => setCreated(null)}>Done</button>}>
        {created && <div className="space-y-3 text-sm"><p>Share these sign-in details with {created.user.first_name} privately. They can change the password in Settings → Profile.</p><div className="rounded-xl bg-slate-50 p-3 font-mono text-xs dark:bg-ink-950"><div>{created.user.email}</div><div className="mt-1 flex items-center justify-between">{created.temporary_password || created.typed}<button className="btn-ghost btn-sm" onClick={() => navigator.clipboard.writeText(created.temporary_password || created.typed)}><Copy className="h-3.5 w-3.5" /></button></div></div><p className="text-xs text-slate-500">This password is shown only once.</p></div>}
      </Modal>
      <Confirm open={!!confirm} danger title={`Remove ${confirm?.name}?`} text="They lose access straight away." confirmLabel="Remove" busy={busy} onClose={() => setConfirm(null)} onConfirm={async () => { await run(() => del(`/users/${confirm.id}`), 'Removed'); setConfirm(null); load() }} />
    </div>
  )
}

/* ---------- Templates ---------- */
const TPL_TYPES = [['invitation', 'Invitation note'], ['message', 'Message'], ['inmail', 'InMail'], ['email', 'Email'], ['sequence', 'Sequence']]
function Templates() {
  const [rows, setRows] = useState(null)
  const [type, setType] = useState('')
  const [scope, setScope] = useState('mine')
  const [search, setSearch] = useState('')
  const [edit, setEdit] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const [run, busy] = useAction()
  const load = async () => setRows(await get('/templates'))
  useEffect(() => { load() }, [])
  const list = (rows || []).filter((t) => (scope === 'library' ? t.is_library : !t.is_library) && (!type || t.type === type) && (!search || t.name.toLowerCase().includes(search.toLowerCase())))
  const save = async () => {
    const body = { type: edit.type, name: edit.name, subject: edit.subject || null, body: edit.body || null, sequence: edit.type === 'sequence' ? edit.sequence || [] : null }
    if (edit.id) await run(() => put(`/templates/${edit.id}`, body), 'Template saved')
    else await run(() => post('/templates', body), 'Template created')
    setEdit(null); setScope('mine'); load()
  }
  const over = edit?.type === 'invitation' && (edit.body || '').length > 300
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segmented value={scope} onChange={setScope} options={[{ value: 'mine', label: 'My templates' }, { value: 'library', label: 'Library' }]} />
        <select className="input w-44" value={type} onChange={(e) => setType(e.target.value)}><option value="">All types</option>{TPL_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <div className="relative min-w-40 flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input className="input pl-9" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <button className="btn-primary" onClick={() => setEdit({ type: type || 'message', name: '', subject: '', body: '', sequence: [] })}><Plus className="h-4 w-4" />New template</button>
      </div>
      {!rows ? <Loading /> : list.length === 0 ? <div className="card"><Empty icon={FileText} title={scope === 'library' ? 'No library templates of this type' : 'No templates yet'} text="Start from the library or write your own." /></div> : (
        <div className="grid gap-3 md:grid-cols-2">
          {list.map((t) => (
            <div key={t.id} className="card flex flex-col p-4">
              <div className="flex items-start justify-between gap-2"><div><div className="font-bold">{t.name}</div><Badge color="teal">{TPL_TYPES.find((x) => x[0] === t.type)?.[1]}</Badge>{t.is_library && <Badge color="gray" className="ml-1"><Lock className="h-3 w-3" />Library</Badge>}</div></div>
              {t.subject && <div className="mt-2 text-xs font-semibold text-slate-600 dark:text-slate-300">Subject: {t.subject}</div>}
              <p className="mt-2 line-clamp-4 flex-1 whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-400">{t.type === 'sequence' ? `${(t.sequence || []).length} steps: ${(t.sequence || []).map((s) => label(s.type)).join(' → ')}` : t.body}</p>
              <div className="mt-3 flex justify-end gap-1">
                {t.is_library ? <button className="btn-secondary btn-sm" onClick={() => setEdit({ ...t, id: undefined, is_library: false, name: `${t.name} (copy)` })}><Copy className="h-3.5 w-3.5" />Use as a starting point</button> : <>
                  <button className="btn-ghost btn-sm" onClick={() => setEdit({ ...t, id: undefined, name: `${t.name} (copy)` })}><Copy className="h-3.5 w-3.5" /></button>
                  <button className="btn-secondary btn-sm" onClick={() => setEdit(t)}><Pencil className="h-3.5 w-3.5" />Edit</button>
                  <button className="btn-ghost btn-sm text-red-600" onClick={() => setConfirm(t)}><Trash2 className="h-3.5 w-3.5" /></button>
                </>}
              </div>
            </div>
          ))}
        </div>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit template' : 'New template'} size={edit?.type === 'sequence' ? 'xl' : 'lg'} footer={<button className="btn-primary" disabled={busy || !edit?.name || over} onClick={save}>Save template</button>}>
        {edit && <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Name"><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="Type"><select className="input" value={edit.type} disabled={!!edit.id} onChange={(e) => setEdit({ ...edit, type: e.target.value })}>{TPL_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          </div>
          {['email', 'inmail'].includes(edit.type) && <Field label="Subject"><input className="input" value={edit.subject || ''} onChange={(e) => setEdit({ ...edit, subject: e.target.value })} /></Field>}
          {edit.type === 'sequence' ? <StepList steps={edit.sequence || []} onChange={(sequence) => setEdit({ ...edit, sequence })} channel="linkedin_email" /> : <>
            <Field label="Text" hint="Variables: {first_name} {last_name} {company} {job_title} {location}. Spintax like {Hi|Hello} picks one at random.">
              <textarea className="input min-h-40" value={edit.body || ''} onChange={(e) => setEdit({ ...edit, body: e.target.value })} />
            </Field>
            {edit.type === 'invitation' && <div className={cx('text-right text-xs', over ? 'font-semibold text-rose-600' : 'text-slate-500')}>{(edit.body || '').length}/300 characters</div>}
          </>}
        </div>}
      </Modal>
      <Confirm open={!!confirm} danger title={`Delete "${confirm?.name}"?`} confirmLabel="Delete" busy={busy} onClose={() => setConfirm(null)} onConfirm={async () => { await run(() => del(`/templates/${confirm.id}`), 'Deleted'); setConfirm(null); load() }} />
    </div>
  )
}

/* ---------- ICP ---------- */
const ICP_LISTS = [
  ['titles', 'Job titles that fit', 'Words in the job title or headline, e.g. founder, CEO, CFO, managing director.'],
  ['seniority', 'Seniority', 'owner, founder, c-level, director'],
  ['industries', 'Industries', ''],
  ['locations', 'Locations', 'Leave empty for anywhere.'],
  ['company_sizes', 'Company sizes', 'e.g. 1-10, 11-50, 51-200'],
  ['exclude', 'Never a fit if the profile says', 'student, intern, open to work, recruiter'],
]
function Icp({ admin }) {
  const [icp, setIcp] = useState(null)
  const [run, busy] = useAction()
  useEffect(() => { get('/settings').then((s) => setIcp(s.icp)) }, [])
  if (!icp) return <Loading />
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">Every contact gets a 0 to 100 score for how well they match your ideal customer. Campaigns can skip people below a minimum score.</p>
      <div className="card space-y-4 p-5">
        {ICP_LISTS.map(([k, l, hint]) => (
          <Field key={k} label={l} hint={hint ? `${hint} Separate with commas.` : 'Separate with commas.'}>
            <input className="input" disabled={!admin} defaultValue={(icp[k] || []).join(', ')} onBlur={(e) => setIcp({ ...icp, [k]: e.target.value.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean) })} />
          </Field>
        ))}
        <Field label={`Default minimum score: ${icp.min_score}`}><input type="range" min={0} max={100} step={5} disabled={!admin} className="w-full accent-brand-600" value={icp.min_score} onChange={(e) => setIcp({ ...icp, min_score: Number(e.target.value) })} /></Field>
        {admin && <div className="flex justify-end gap-2">
          <button className="btn-secondary" disabled={busy} onClick={async () => { await run(() => post('/settings/rescore'), (r) => `Re-scored ${r.rescored ?? 'all'} contacts`) }}>Re-score all contacts</button>
          <button className="btn-primary" disabled={busy} onClick={async () => { const s = await run(() => put('/settings', { icp }), 'ICP saved'); setIcp(s.icp) }}>Save</button>
        </div>}
      </div>
    </div>
  )
}

/* ---------- Safety ---------- */
function Safety({ admin }) {
  const { user } = useAuth()
  const { reloadChrome } = useOutletContext() || {}
  const [s, setS] = useState(null)
  const [eng, setEng] = useState(null)
  const [limits, setLimits] = useState(null)
  const [liveOpen, setLiveOpen] = useState(false)
  const [phrase, setPhrase] = useState('')
  const [run, busy] = useAction()
  const load = async () => { const d = await get('/settings'); setS(d.safety); setEng(d.engine); setLimits({ d: d.limits_defaults, m: d.limits_max }) }
  useEffect(() => { load() }, [])
  const set = async (patch, msg) => { const r = await run(() => post('/settings/safety', patch), msg); setS(r); reloadChrome?.() }
  if (!s) return <Loading />
  const owner = user.role === 'owner'
  return (
    <div className="space-y-5">
      <div className={cx('card p-5', s.live_mode ? 'border-rose-300' : 'border-brand-200')}>
        <div className="flex items-start gap-4">
          <div className={cx('grid h-12 w-12 shrink-0 place-items-center rounded-2xl', s.live_mode ? 'bg-rose-100 text-rose-700' : 'bg-brand-100 text-brand-800')}>{s.live_mode ? <AlertTriangle className="h-6 w-6" /> : <ShieldCheck className="h-6 w-6" />}</div>
          <div className="flex-1">
            <div className="text-lg font-bold">{s.live_mode ? 'Live mode is on' : 'Simulation mode is on'}</div>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{s.live_mode ? 'Accounts set to "Real browser" take real actions on LinkedIn within their daily limits and working hours. Simulated accounts still never touch LinkedIn.' : 'Nothing is sent to LinkedIn. Invites, acceptances, messages and replies are simulated so you can test campaigns, the inbox and the AI safely.'}</p>
            {s.live_mode && s.live_confirmed_by && <p className="mt-1 text-xs text-slate-500">Turned on by {s.live_confirmed_by.user} on {fmtDate(s.live_confirmed_by.at)}.</p>}
            <div className="mt-3">
              {s.live_mode ? <button className="btn-secondary" disabled={busy || !owner} onClick={() => set({ live_mode: false }, 'Back to Simulation mode')}>Switch back to Simulation</button>
                : <button className="btn-danger" disabled={!owner} onClick={() => { setPhrase(''); setLiveOpen(true) }}>Turn on Live mode…</button>}
              {!owner && <span className="ml-2 text-xs text-slate-500">Only the owner can change this.</span>}
            </div>
          </div>
        </div>
      </div>
      <div className="card space-y-4 p-5">
        <Toggle disabled={!admin} checked={s.global_pause} onChange={(v) => set({ global_pause: v }, v ? 'All sending paused' : 'Sending resumed')} label="Pause all sending" description="Emergency stop: no campaign takes any action until you turn this off." />
        <Toggle disabled={!admin || s.live_mode} checked={s.fast_mode} onChange={(v) => set({ fast_mode: v }, 'Saved')} label="Fast simulation" description="A campaign day passes in about 15 seconds, so you can watch a whole sequence run. Simulation only." />
        <Toggle disabled={!admin || s.live_mode} checked={s.ignore_hours} onChange={(v) => set({ ignore_hours: v }, 'Saved')} label="Ignore working hours in simulation" description="Lets you test outside office hours. Simulation only." />
        <div className="text-xs text-slate-500">The engine last ran {s.last_tick ? timeAgo(s.last_tick) : 'never'}. It runs every minute while the scheduler is running.</div>
      </div>
      {eng && <div className="card space-y-4 p-5">
        <div className="font-bold">Simulation behaviour</div>
        <Field label={`Simulated acceptance rate: ${Math.round(eng.sim_accept_rate * 100)}%`}><input type="range" min={0} max={1} step={0.05} disabled={!admin} className="w-full accent-brand-600" value={eng.sim_accept_rate} onChange={(e) => setEng({ ...eng, sim_accept_rate: Number(e.target.value) })} /></Field>
        <Field label={`Simulated reply rate: ${Math.round(eng.sim_reply_rate * 100)}%`}><input type="range" min={0} max={1} step={0.05} disabled={!admin} className="w-full accent-brand-600" value={eng.sim_reply_rate} onChange={(e) => setEng({ ...eng, sim_reply_rate: Number(e.target.value) })} /></Field>
        {admin && <div className="flex justify-end"><button className="btn-primary" disabled={busy} onClick={() => run(() => put('/settings', { engine: eng }), 'Saved')}>Save</button></div>}
      </div>}
      <div className="card p-5">
        <div className="font-bold">Limits</div>
        <p className="mt-1 text-sm text-slate-500">None. Peers Leads has no daily caps, no gaps between actions and no working hours: campaigns send as fast as the browser can, any day and any time. LinkedIn may still restrict an account that does too much.</p>
      </div>
      <Modal open={liveOpen} onClose={() => setLiveOpen(false)} title="Turn on Live mode?" size="sm"
        footer={<button className="btn-danger" disabled={busy || phrase.trim() !== 'SEND FOR REAL'} onClick={async () => { await set({ live_mode: true, confirm: phrase }, 'Live mode is on'); setLiveOpen(false) }}>Turn on Live mode</button>}>
        <div className="space-y-3 text-sm">
          <p>Accounts set to <b>Real browser</b> will send real connection requests and messages on LinkedIn.</p>
          <ul className="list-disc space-y-1 pl-5 text-slate-600 dark:text-slate-400">
            <li>Automating LinkedIn breaks its user agreement and can get the account restricted.</li>
            <li>Keep limits low (15 to 25 invites a day) and warm new accounts up slowly.</li>
            <li>Fast simulation and ignoring working hours are switched off.</li>
          </ul>
          <Field label='Type "SEND FOR REAL" to confirm'><input className="input font-mono" value={phrase} onChange={(e) => setPhrase(e.target.value)} /></Field>
        </div>
      </Modal>
    </div>
  )
}

/* ---------- AI ---------- */
function Ai({ admin }) {
  const [d, setD] = useState(null)
  const [cfg, setCfg] = useState(null)
  const [company, setCompany] = useState('')
  const [run, busy] = useAction()
  const load = async () => { const s = await get('/settings'); setD(s); setCfg(s.ai); setCompany(s.company.name) }
  useEffect(() => { load() }, [])
  if (!d) return <Loading />
  const st = d.ai_status
  return (
    <div className="space-y-5">
      <div className="card space-y-4 p-5">
        <div className="flex items-center gap-3"><div className={cx('h-3 w-3 rounded-full', st.online ? 'bg-green-500' : 'bg-rose-500')} /><div className="font-bold">Local AI (Ollama) is {st.online ? 'running' : 'not reachable'}</div><button className="btn-ghost btn-sm ml-auto" onClick={load}>Check again</button></div>
        <p className="text-sm text-slate-500">Peers Leads uses Ollama on this computer to sort replies, draft answers and write messages. Nothing is sent to an outside AI service. If Ollama is off, simple built-in rules are used instead.</p>
        <Toggle disabled={!admin} checked={!!cfg.enabled} onChange={(v) => setCfg({ ...cfg, enabled: v })} label="Use the local AI" />
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Ollama address"><input className="input" disabled={!admin} value={cfg.url} onChange={(e) => setCfg({ ...cfg, url: e.target.value })} /></Field>
          <Field label="Model">{st.models.length ? <select className="input" disabled={!admin} value={cfg.model} onChange={(e) => setCfg({ ...cfg, model: e.target.value })}>{[...new Set([cfg.model, ...st.models])].map((m) => <option key={m}>{m}</option>)}</select> : <input className="input" disabled={!admin} value={cfg.model} onChange={(e) => setCfg({ ...cfg, model: e.target.value })} />}</Field>
        </div>
        <Field label="Company name used in messages"><input className="input" disabled={!admin} value={company} onChange={(e) => setCompany(e.target.value)} /></Field>
        {admin && <div className="flex justify-end"><button className="btn-primary" disabled={busy} onClick={async () => { const s = await run(() => put('/settings', { ai: cfg, company: { name: company } }), 'Saved'); setD(s) }}>Save</button></div>}
      </div>
    </div>
  )
}

/* ---------- API tokens ---------- */
function Api() {
  const [rows, setRows] = useState(null)
  const [name, setName] = useState('')
  const [token, setToken] = useState(null)
  const [run, busy] = useAction()
  const toast = useToast()
  const load = async () => setRows(await get('/me/tokens'))
  useEffect(() => { load() }, [])
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">Tokens let your own scripts or tools (for example an n8n flow or another app) use the Peers Leads REST API at <code className="rounded bg-slate-100 px-1 dark:bg-ink-800">/api</code> with the header <code className="rounded bg-slate-100 px-1 dark:bg-ink-800">Authorization: Bearer &lt;token&gt;</code> and <code className="rounded bg-slate-100 px-1 dark:bg-ink-800">X-Workspace-Id</code>.</p>
      <div className="card flex gap-2 p-4"><input className="input" placeholder="Token name, e.g. n8n" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn-primary shrink-0" disabled={busy || !name} onClick={async () => { const r = await run(() => post('/me/tokens', { name })); setToken(r.token); setName(''); load() }}><Plus className="h-4 w-4" />Create token</button></div>
      {token && <div className="card border-amber-300 p-4 text-sm"><div className="mb-2 font-semibold">Copy this token now. It won't be shown again.</div><div className="flex items-center gap-2 rounded-lg bg-slate-50 p-2 font-mono text-xs dark:bg-ink-950"><span className="flex-1 break-all">{token}</span><button className="btn-ghost btn-sm" onClick={() => { navigator.clipboard.writeText(token); toast('Copied') }}><Copy className="h-3.5 w-3.5" /></button></div></div>}
      <div className="card overflow-hidden">
        {!rows ? <Loading /> : rows.length === 0 ? <Empty icon={KeyRound} title="No tokens" /> : (
          <table className="table"><thead><tr><th>Name</th><th>Created</th><th>Last used</th><th /></tr></thead>
            <tbody>{rows.map((t) => <tr key={t.id}><td className="font-semibold">{t.name}</td><td>{fmtDate(t.created_at)}</td><td>{t.last_used_at ? timeAgo(t.last_used_at) : 'Never'}</td><td className="text-right"><button className="btn-ghost btn-sm text-red-600" onClick={async () => { await run(() => del(`/me/tokens/${t.id}`), 'Token revoked'); load() }}><Trash2 className="h-4 w-4" /></button></td></tr>)}</tbody>
          </table>
        )}
      </div>
    </div>
  )
}

export default function Settings() {
  const params = useParams()
  const nav = useNavigate()
  const { user } = useAuth()
  const section = params['*'] || 'profile'
  const admin = ['owner', 'admin'].includes(user?.role)
  const C = user?.role === 'member' ? Profile : { profile: Profile, workspaces: Workspaces, team: Team, templates: Templates, icp: Icp, safety: Safety, ai: Ai, api: Api }[section] || Profile
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Settings" subtitle={SECTIONS.find((s) => s[0] === section)?.[1]} />
      <div className="grid gap-6 md:grid-cols-[220px_1fr]">
        <nav className="flex gap-1 overflow-x-auto md:flex-col">
          {SECTIONS.filter(([k]) => user?.role !== 'member' || k === 'profile').map(([k, l, I]) => <button key={k} onClick={() => nav(k === 'profile' ? '/settings' : `/settings/${k}`)} className={cx('flex items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-left text-sm font-semibold', section === k ? 'bg-brand-50 text-brand-800 dark:bg-ink-800 dark:text-brand-200' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-ink-800')}><I className="h-4 w-4" />{l}</button>)}
        </nav>
        <div className="min-w-0"><C admin={admin} /></div>
      </div>
    </div>
  )
}
