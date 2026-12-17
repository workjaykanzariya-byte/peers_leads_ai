import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { UsersRound, UserPlus, Users, UserCheck, UserX, MessageSquareReply, Send, Pencil, ExternalLink } from 'lucide-react'
import { get, post, put, timeAgo } from '../lib/api'
import { Avatar, Badge, Field, Loading, Modal, PageHeader, PasswordInput, Select, Stat, Toggle, cx, label, useAction } from '../components/ui'

/** Owner / admin view of the sales team: who has which leads and how far each one is. */
export default function Team() {
  const [d, setD] = useState(null)
  const [adding, setAdding] = useState(null)
  const [editing, setEditing] = useState(null)
  const [assign, setAssign] = useState(null)
  const [created, setCreated] = useState(null)
  const [run, busy] = useAction()
  const load = async () => setD(await get('/team'))
  useEffect(() => { load() }, [])
  if (!d) return <Loading />

  const people = d.members.filter((m) => !m.email.endsWith('@peersleads.test'))
  const team = people.filter((m) => m.role !== 'owner')
  const assigned = d.total_leads - d.unassigned.leads
  const pct = (n) => (d.total_leads ? Math.round((n / d.total_leads) * 100) : 0)

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader icon={UsersRound} title="Sales team" subtitle="Give leads to your team, and see how far each person has taken them."
        actions={<>
          <button className="btn-secondary" disabled={!people.length} onClick={() => setAssign({ user_id: team[0]?.id || people[0]?.id, campaign_id: d.campaigns[0]?.id || '', future: true, only_unassigned: true })}><UserCheck className="h-4 w-4" />Assign a campaign</button>
          <button className="btn-primary" onClick={() => setAdding({ first_name: '', last_name: '', email: '', phone: '', password: '', role: 'member' })}><UserPlus className="h-4 w-4" />Add team member</button>
        </>} />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="All leads" value={d.total_leads} icon={Users} />
        <Stat label="Assigned" value={assigned} sub={`${pct(assigned)}% of all leads`} icon={UserCheck} color="text-emerald-700 bg-emerald-50" />
        <Stat label="Nobody has them yet" value={d.unassigned.leads} icon={UserX} color="text-amber-700 bg-amber-50" />
        <Stat label="Team members" value={team.length} sub={`${team.filter((m) => m.active).length} active`} icon={UsersRound} color="text-violet-700 bg-violet-50" />
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto scroll-thin">
          <table className="table">
            <thead><tr>
              <th>Person</th><th className="text-right">Leads</th><th>Share</th><th className="text-right">Invited</th><th className="text-right">Connected</th>
              <th className="text-right">Replied</th><th className="text-right">Interested</th><th className="text-right">Meetings</th>
              <th className="text-right" title="Chats where the lead wrote last">Waiting on them</th><th className="text-right">Replies sent (7 days)</th><th>Pipeline</th><th />
            </tr></thead>
            <tbody>
              {people.map((m) => <Row key={m.id} m={m} s={m.stats} pct={pct(m.stats.leads)} onEdit={() => setEditing({ ...m, password: '' })} onAssign={() => setAssign({ user_id: m.id, campaign_id: d.campaigns[0]?.id || '', future: true, only_unassigned: true })} />)}
              <Row m={{ id: 'none', name: 'Not assigned', role: '' }} s={d.unassigned} pct={pct(d.unassigned.leads)} muted />
            </tbody>
          </table>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="px-4 pt-4 font-bold">Campaigns and who has their leads</div>
        <table className="table mt-2">
          <thead><tr><th>Campaign</th><th className="text-right">Leads</th><th className="text-right">Not assigned</th><th>New leads go to</th><th /></tr></thead>
          <tbody>{d.campaigns.map((c) => {
            const to = people.find((m) => m.id === c.assigned_to)
            return (
              <tr key={c.id}>
                <td><Link to={`/campaigns/${c.id}`} className="font-semibold hover:text-brand-700">{c.name}</Link> <Badge>{label(c.status)}</Badge></td>
                <td className="text-right tabular-nums">{c.n}</td>
                <td className={cx('text-right tabular-nums', c.unassigned > 0 && 'font-semibold text-amber-700')}>{c.unassigned}</td>
                <td>{to ? to.name : <span className="text-slate-400">Nobody (stay unassigned)</span>}</td>
                <td className="text-right"><button className="btn-ghost btn-sm" onClick={() => setAssign({ user_id: c.assigned_to || team[0]?.id || people[0]?.id, campaign_id: c.id, future: true, only_unassigned: true })}><UserCheck className="h-3.5 w-3.5" />Assign</button></td>
              </tr>
            )
          })}</tbody>
        </table>
      </div>

      <Modal open={!!assign} onClose={() => setAssign(null)} title="Assign a campaign's leads" subtitle="The person sees these leads, their chats and pipeline cards when they sign in."
        footer={<button className="btn-primary" disabled={busy || !assign?.campaign_id} onClick={async () => {
          await run(() => post('/team/assign', { ...assign, user_id: assign.user_id || null }), (r) => `${r.count} leads assigned`); setAssign(null); load()
        }}>Assign</button>}>
        {assign && <div className="space-y-4">
          <Field label="Campaign"><Select className="input" value={assign.campaign_id} onChange={(e) => setAssign({ ...assign, campaign_id: Number(e.target.value) })}>
            {d.campaigns.map((c) => <option key={c.id} value={c.id}>{`${c.name} (${c.n} leads, ${c.unassigned} not assigned)`}</option>)}
          </Select></Field>
          <Field label="Give them to"><Select className="input" value={assign.user_id || ''} onChange={(e) => setAssign({ ...assign, user_id: e.target.value ? Number(e.target.value) : null })}>
            <option value="">Nobody (take them back)</option>
            {people.filter((m) => m.active).map((m) => <option key={m.id} value={m.id}>{m.name}{m.role === 'owner' ? ' (you)' : ''}</option>)}
          </Select></Field>
          <Toggle checked={assign.only_unassigned} onChange={(v) => setAssign({ ...assign, only_unassigned: v })} label="Only leads nobody has yet" description="Leave on to keep leads already given to someone else where they are." />
          <Toggle checked={assign.future} onChange={(v) => setAssign({ ...assign, future: v })} label="Also give them the new leads this campaign finds" description="Every person the campaign adds from now on goes straight to them." />
        </div>}
      </Modal>

      <MemberModal open={!!adding} value={adding} setValue={setAdding} title="Add a team member" busy={busy} isNew
        onSave={async () => { const r = await run(() => post('/users', { ...adding, password: adding.password || undefined })); if (r) { setAdding(null); setCreated({ ...r, typed: adding.password }); load() } }} />
      <MemberModal open={!!editing} value={editing} setValue={setEditing} title={`Edit ${editing?.name || ''}`} busy={busy}
        onSave={async () => {
          const { first_name, last_name, email, phone, role, active, password } = editing
          await run(() => put(`/users/${editing.id}`, { first_name, last_name, email, phone, role, active, ...(password ? { password } : {}) }), 'Saved'); setEditing(null); load()
        }} />
      <Modal open={!!created} onClose={() => setCreated(null)} title="Team member added" size="sm" footer={<button className="btn-primary" onClick={() => setCreated(null)}>Done</button>}>
        {created && <div className="space-y-3 text-sm">
          <p>{created.user.first_name} signs in on the normal Peers Leads sign-in page with:</p>
          <div className="rounded-xl bg-slate-50 p-3 font-mono text-xs dark:bg-ink-950"><div>{created.user.email}</div><div>{created.temporary_password || created.typed}</div></div>
          <p className="text-slate-500">Share the password privately. They can change it in Settings → Profile. Next, assign them some leads.</p>
        </div>}
      </Modal>
    </div>
  )
}

function Row({ m, s, pct, muted, onEdit, onAssign }) {
  const leadsLink = `/contacts?assigned_to=${m.id}`
  return (
    <tr className={cx(muted && 'bg-slate-50/60 dark:bg-ink-950/40', m.active === false && 'opacity-60')}>
      <td>
        <div className="flex items-center gap-2.5">
          {!muted && <Avatar name={m.name} />}
          <div className="min-w-0">
            <div className="font-semibold">{m.name} {m.role === 'owner' && <Badge color="violet">Owner</Badge>}{m.role === 'admin' && <Badge color="blue">Admin</Badge>}{m.active === false && <Badge>Disabled</Badge>}</div>
            {!muted && <div className="text-xs text-slate-500">{m.email}{m.phone ? ` · ${m.phone}` : ''}</div>}
            {!muted && s.last_reply_at && <div className="text-[11px] text-slate-400">Last reply {timeAgo(s.last_reply_at)}</div>}
          </div>
        </div>
      </td>
      <td className="text-right font-bold tabular-nums"><Link to={leadsLink} className="hover:text-brand-700">{s.leads}</Link></td>
      <td className="w-32"><div className="flex items-center gap-2"><div className="h-1.5 flex-1 rounded-full bg-slate-100 dark:bg-ink-800"><div className={cx('h-1.5 rounded-full', muted ? 'bg-amber-400' : 'bg-brand-500')} style={{ width: `${pct}%` }} /></div><span className="w-9 text-right text-xs tabular-nums text-slate-500">{pct}%</span></div></td>
      <td className="text-right tabular-nums">{s.invited}</td>
      <td className="text-right tabular-nums">{s.connected}</td>
      <td className="text-right tabular-nums">{s.replied}</td>
      <td className="text-right tabular-nums">{s.interested}</td>
      <td className="text-right tabular-nums">{s.meetings}</td>
      <td className={cx('text-right tabular-nums', s.needs_reply > 0 && 'font-semibold text-amber-700')}>{s.needs_reply}</td>
      <td className="text-right tabular-nums">{muted ? '—' : s.replies_sent_7d}</td>
      <td><div className="flex max-w-60 flex-wrap gap-1">{s.stages.map((st) => <span key={st.id} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] dark:bg-ink-800">{st.name} {st.n}</span>)}{!s.stages.length && <span className="text-xs text-slate-400">—</span>}</div></td>
      <td className="whitespace-nowrap text-right">
        <Link to={leadsLink} className="btn-ghost btn-sm" title="See these leads in Contacts"><ExternalLink className="h-3.5 w-3.5" />Leads</Link>
        {onAssign && <button className="btn-ghost btn-sm" onClick={onAssign}><UserCheck className="h-3.5 w-3.5" />Assign</button>}
        {onEdit && m.role !== 'owner' && <button className="btn-ghost btn-sm" onClick={onEdit}><Pencil className="h-3.5 w-3.5" /></button>}
      </td>
    </tr>
  )
}

function MemberModal({ open, value, setValue, title, onSave, busy, isNew }) {
  const v = value || {}
  const ok = v.first_name && v.email && (!v.password || v.password.length >= 8)
  return (
    <Modal open={open} onClose={() => setValue(null)} title={title} footer={<button className="btn-primary" disabled={busy || !ok} onClick={onSave}>{isNew ? 'Add member' : 'Save'}</button>}>
      {value && <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="First name"><input className="input" value={v.first_name || ''} onChange={(e) => setValue({ ...v, first_name: e.target.value })} /></Field>
          <Field label="Last name"><input className="input" value={v.last_name || ''} onChange={(e) => setValue({ ...v, last_name: e.target.value })} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Email (used to sign in)"><input className="input" type="email" value={v.email || ''} onChange={(e) => setValue({ ...v, email: e.target.value })} /></Field>
          <Field label="Mobile"><input className="input" value={v.phone || ''} onChange={(e) => setValue({ ...v, phone: e.target.value })} /></Field>
        </div>
        <Field label={isNew ? 'Password' : 'New password'} hint={isNew ? 'At least 8 characters. Leave empty and one is made for you.' : 'Leave empty to keep their current password. A new one signs them out everywhere.'}>
          <PasswordInput value={v.password} onChange={(pw) => setValue({ ...v, password: pw })} />
        </Field>
        <Field label="Role"><Select className="input" value={v.role || 'member'} onChange={(e) => setValue({ ...v, role: e.target.value })}>
          <option value="member">Sales team member: sees only the leads you assign</option>
          <option value="admin">Admin: sees everything, can manage the team</option>
        </Select></Field>
        {!isNew && <Toggle checked={v.active !== false} onChange={(a) => setValue({ ...v, active: a })} label="Can sign in" description="Turn off to block their access straight away. Their leads stay assigned to them." />}
        <div className="flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600 dark:bg-ink-950 dark:text-slate-400">
          <MessageSquareReply className="mt-0.5 h-4 w-4 shrink-0" /><span>Members answer their leads in the Inbox. Replies go out from the LinkedIn account the chat belongs to, and each reply shows who sent it. Members can't see or change LinkedIn accounts, campaigns or settings.</span>
        </div>
      </div>}
    </Modal>
  )
}

export function MemberHome({ data }) {
  const s = data
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <PageHeader icon={UserCheck} title="My leads" subtitle="The people assigned to you, and what needs your answer." />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="My leads" value={s.leads} icon={Users} />
        <Stat label="Waiting for my reply" value={s.needs_reply} icon={MessageSquareReply} color="text-amber-700 bg-amber-50" />
        <Stat label="Interested" value={s.interested} sub={`${s.meetings} meetings`} icon={UserCheck} color="text-emerald-700 bg-emerald-50" />
        <Stat label="Replies I sent (7 days)" value={s.replies_sent_7d} sub={`${s.replies_sent_30d} in 30 days`} icon={Send} color="text-violet-700 bg-violet-50" />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="card p-4">
          <div className="mb-3 flex items-center justify-between"><div className="font-bold">Waiting for my reply</div><Link to="/inbox" className="text-xs font-semibold text-brand-700">Open Inbox →</Link></div>
          {!s.waiting.length ? <p className="text-sm text-slate-500">Nothing waiting. Nice work.</p> : s.waiting.map((c) => (
            <Link key={c.id} to={`/inbox?c=${c.id}`} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-slate-50 dark:hover:bg-ink-800">
              <Avatar name={`${c.contact?.first_name || ''} ${c.contact?.last_name || ''}`} src={c.contact?.avatar_url} />
              <div className="min-w-0 flex-1"><div className="text-sm font-semibold">{c.contact?.first_name} {c.contact?.last_name}</div><div className="truncate text-xs text-slate-500">{c.last_message?.body}</div></div>
              <span className="text-[11px] text-slate-400">{timeAgo(c.last_message_at)}</span>
            </Link>
          ))}
        </div>
        <div className="card p-4">
          <div className="mb-3 font-bold">Where my leads are</div>
          <div className="grid grid-cols-3 gap-2 text-center text-sm">
            {[['Invited', s.invited], ['Connected', s.connected], ['Replied', s.replied], ['Interested', s.interested], ['Meetings', s.meetings], ['Won', s.won]].map(([l, n]) => (
              <div key={l} className="rounded-xl bg-slate-50 p-3 dark:bg-ink-950"><div className="text-xl font-bold tabular-nums">{n}</div><div className="text-xs text-slate-500">{l}</div></div>
            ))}
          </div>
          {s.stages.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{s.stages.map((st) => <span key={st.id} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs dark:bg-ink-800">{st.name}: {st.n}</span>)}</div>}
          {s.campaigns.length > 0 && <div className="mt-4 text-xs text-slate-500">From campaigns: {s.campaigns.map((c) => `${c.name} (${c.n})`).join(', ')}</div>}
          <Link to="/contacts" className="btn-secondary btn-sm mt-4">See all my leads</Link>
        </div>
      </div>
      {s.reminders.length > 0 && (
        <div className="card p-4">
          <div className="mb-2 font-bold">My follow-ups</div>
          {s.reminders.map((r) => <div key={r.id} className="flex justify-between border-t border-slate-100 py-2 text-sm first:border-0 dark:border-ink-800"><span>{r.contact ? `${r.contact.first_name} ${r.contact.last_name || ''}: ` : ''}{r.details || 'Follow up'}</span><span className="text-xs text-slate-500">{new Date(r.scheduled_for).toLocaleString()}</span></div>)}
        </div>
      )}
    </div>
  )
}
