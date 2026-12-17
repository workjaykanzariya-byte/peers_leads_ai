import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ExternalLink, Mail, MapPin, Building2, Briefcase, Save, Search as SearchIcon, RefreshCw, Heart, Repeat2, Phone, Copy, Globe, Users, Calendar, Factory, Plus, X, UserCheck } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { get, put, post, fmtDateTime, fullName } from '../lib/api'
import { Avatar, Badge, Drawer, IcpBadge, Loading, Select, StatusBadge, label, useAction } from './ui'

const LEAD_STATUSES = ['new', 'contacted', 'replied', 'interested', 'not_interested', 'meeting', 'won', 'lost']

export default function ContactDrawer({ id, onClose, onChanged }) {
  const { user } = useAuth()
  const member = user?.role === 'member'
  const [c, setC] = useState(null)
  const [notes, setNotes] = useState('')
  const [run, busy] = useAction()
  const [refreshing, setRefreshing] = useState(false)
  const refreshDetails = async () => {
    setRefreshing(true)
    try { const d = await run(() => post(`/contacts/${id}/refresh-details`), 'Updated from LinkedIn'); if (d) { setC(d) } } finally { setRefreshing(false) }
  }
  const [posts, setPosts] = useState(null)
  const [postsState, setPostsState] = useState('')
  const loadPosts = async () => {
    setPostsState('loading')
    try { setPosts(await post(`/contacts/${id}/posts`)); setPostsState('') } catch (e) { setPostsState(e.message || 'Could not read posts') }
  }
  const load = async () => {
    const d = await get(`/contacts/${id}`); setC(d); setNotes(d.notes || '')
    const cached = d.custom_fields?.linkedin_posts
    setPosts(cached || null)
    // Read fresh posts from LinkedIn when we have none from the last 24 hours.
    if (!member && d.linkedin_url && (!cached || Date.now() - new Date(cached.fetched_at).getTime() > 864e5)) loadPosts()
  }
  useEffect(() => { if (id) { setC(null); load() } }, [id])

  const save = async (patch, msg = 'Saved') => { await run(() => put(`/contacts/${id}`, patch), msg); await load(); onChanged?.() }

  return (
    <Drawer open={!!id} onClose={onClose} title="Contact">
      {!c ? <Loading /> : (
        <div className="space-y-5">
          <div className="flex items-start gap-3">
            <Avatar name={fullName(c)} src={c.avatar_url} size="h-14 w-14 text-lg" />
            <div className="min-w-0 flex-1">
              <div className="text-lg font-bold">{fullName(c)}</div>
              <div className="text-sm text-slate-500">{c.headline}</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <StatusBadge status={c.connection_status === 'none' ? 'new' : c.connection_status} />
                <StatusBadge status={c.lead_status} />
                {c.is_open_profile && <Badge color="blue">Open profile</Badge>}
                {c.blocked && <Badge color="red">Blocked</Badge>}
                {c.custom_fields?.demo && <Badge color="amber">Sample profile</Badge>}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-sm">
            {c.job_title && <div className="flex gap-2"><Briefcase className="h-4 w-4 text-slate-400" />{c.job_title}</div>}
            {c.company && <div className="flex gap-2"><Building2 className="h-4 w-4 text-slate-400" />{c.company}</div>}
            {c.location && <div className="flex gap-2"><MapPin className="h-4 w-4 text-slate-400" />{c.location}</div>}
            {c.email ? <div className="col-span-2 flex items-center gap-2"><Mail className="h-4 w-4 text-slate-400" /><span className="break-all">{c.email}</span>{c.email_status === 'guessed' ? <span className="text-xs text-amber-600">(guessed)</span> : c.email_status && <span className="text-xs text-slate-400">({c.email_status === 'linkedin' ? 'from LinkedIn' : c.email_status})</span>}<CopyBtn v={c.email} /></div>
              : !member && <button className="flex items-center gap-2 text-left text-brand-700" onClick={async () => { await run(() => post('/contacts/bulk', { ids: [c.id], action: 'find_email' }), 'Email lookup done'); load() }}><SearchIcon className="h-4 w-4" />Find email</button>}
            {c.phone && <div className="col-span-2 flex items-center gap-2"><Phone className="h-4 w-4 text-slate-400" />{c.phone}<CopyBtn v={c.phone} /></div>}
            <ExtraPhones c={c} save={save} busy={busy} />
            {c.linkedin_url && <a href={c.linkedin_url} target="_blank" rel="noreferrer" className="flex gap-2 text-brand-700"><ExternalLink className="h-4 w-4" />LinkedIn profile</a>}
          </div>

          {!member && <AssignTo c={c} save={save} />}

          {c.linkedin_url && !member && (
            <button className="btn-secondary btn-sm w-full" disabled={refreshing} onClick={refreshDetails}>
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />{refreshing ? 'Reading LinkedIn (about 30 seconds)…' : 'Update photo, email, phone & company from LinkedIn'}
            </button>
          )}

          {c.custom_fields?.company && <CompanyCard co={c.custom_fields.company} />}

          <div className="rounded-xl bg-slate-50 p-4 dark:bg-ink-950">
            <div className="mb-2 flex items-center justify-between"><span className="text-xs font-semibold uppercase text-slate-500">ICP score</span><IcpBadge score={c.icp_score} /></div>
            <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-400">{(c.icp_reasons || []).map((r, i) => <li key={i}>• {r}</li>)}</ul>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Lead status</label>
              <select className="input" value={c.lead_status} onChange={(e) => save({ lead_status: e.target.value })}>
                {LEAD_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Tags (comma separated)</label>
              <input className="input" defaultValue={(c.tags || []).join(', ')} onBlur={(e) => {
                const tags = e.target.value.split(',').map((t) => t.trim()).filter(Boolean)
                if (tags.join(',') !== (c.tags || []).join(',')) save({ tags })
              }} />
            </div>
          </div>
          <div>
            <label className="label">Notes</label>
            <textarea className="input min-h-20" value={notes} onChange={(e) => setNotes(e.target.value)} />
            <button className="btn-secondary btn-sm mt-2" disabled={busy || notes === (c.notes || '')} onClick={() => save({ notes })}><Save className="h-3.5 w-3.5" />Save notes</button>
          </div>

          {c.campaigns?.length > 0 && (
            <div>
              <h4 className="mb-2 text-sm font-bold">Campaigns</h4>
              {c.campaigns.map((l) => (
                <Link key={l.id} to={`/campaigns/${l.campaign_id}`} className="mb-1 flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 text-sm hover:bg-slate-50 dark:border-ink-800">
                  <span>{l.campaign?.name}</span><StatusBadge status={l.status} />
                </Link>
              ))}
            </div>
          )}
          {c.conversations?.length > 0 && (
            <Link to={`/inbox?c=${c.conversations[0].id}`} className="btn-secondary w-full">Open conversation</Link>
          )}

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h4 className="text-sm font-bold">Recent LinkedIn posts</h4>
              {c.linkedin_url && <button className="btn-ghost btn-sm" disabled={postsState === 'loading'} onClick={loadPosts}><RefreshCw className={`h-3.5 w-3.5 ${postsState === 'loading' ? 'animate-spin' : ''}`} />{postsState === 'loading' ? 'Reading LinkedIn…' : 'Refresh'}</button>}
            </div>
            {postsState && postsState !== 'loading' && <p className="mb-2 text-xs text-rose-600">{postsState}</p>}
            {!posts && postsState === 'loading' && <p className="text-sm text-slate-500">Reading their activity on LinkedIn (about 20 seconds)…</p>}
            {posts && posts.posts.length === 0 && <p className="text-sm text-slate-500">No posts or reposts on their LinkedIn activity.</p>}
            {posts?.posts?.map((p, i) => (
              <div key={i} className="mb-2 rounded-lg border border-slate-100 p-2.5 text-xs dark:border-ink-800">
                <div className="mb-1 flex items-center gap-2 text-slate-500">
                  {p.reposted ? <><Repeat2 className="h-3.5 w-3.5" />Reposted</> : 'Posted'}{p.time && <span>· {p.time} ago</span>}
                  {p.liked && <span className="ml-auto flex items-center gap-1 text-brand-700"><Heart className="h-3 w-3" />You liked this</span>}
                </div>
                <p className="line-clamp-4 whitespace-pre-wrap text-slate-700 dark:text-slate-300">{p.text}</p>
                {(p.images?.length > 0 || p.video) && (
                  <div className={`mt-2 grid gap-1 ${(p.images?.length || 0) > 1 ? 'grid-cols-2' : ''}`}>
                    {p.video && (p.video.src
                      ? <video src={p.video.src} poster={p.video.poster || undefined} controls className="w-full rounded-md bg-black" />
                      : p.video.poster && <a href={p.url || '#'} target="_blank" rel="noreferrer" className="relative block"><img src={p.video.poster} alt="" className="w-full rounded-md" /><span className="absolute inset-0 grid place-items-center text-3xl text-white drop-shadow">▶</span></a>)}
                    {(p.images || []).map((src) => <a key={src} href={p.url || src} target="_blank" rel="noreferrer"><img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" className="max-h-64 w-full rounded-md object-cover" onError={(e) => { e.currentTarget.style.display = 'none' }} /></a>)}
                  </div>
                )}
                {p.url && <a href={p.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 font-semibold text-brand-700">Open post <ExternalLink className="h-3 w-3" /></a>}
              </div>
            ))}
            {posts?.fetched_at && <p className="text-[11px] text-slate-400">Read from LinkedIn {fmtDateTime(posts.fetched_at)}</p>}
          </div>

          <div>
            <h4 className="mb-2 text-sm font-bold">Timeline</h4>
            {c.timeline.length === 0 && <p className="text-sm text-slate-500">Peers Leads hasn't done anything with this person yet. Visits, likes, invites and messages from campaigns show up here.</p>}
            <ol className="relative ml-2 border-l border-slate-200 dark:border-ink-800">
              {c.timeline.map((a) => (
                <li key={a.id} className="mb-3 ml-4">
                  <span className={`absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full border-2 border-white ${a.status === 'failed' ? 'bg-rose-500' : a.status === 'skipped' || a.status === 'retried' ? 'bg-amber-400' : 'bg-brand-500'}`} />
                  <div className="text-sm font-semibold">{label(a.type)} {a.status === 'simulated' && <span className="text-xs font-normal text-slate-400">(simulated)</span>}{a.status === 'failed' && <span className="text-xs font-normal text-rose-600"> failed: {a.meta?.error}</span>}{a.status === 'skipped' && <span className="text-xs font-normal text-amber-700"> skipped: {a.meta?.error}</span>}{a.status === 'retried' && <span className="text-xs font-normal text-slate-500"> retried: {a.meta?.error}</span>}</div>
                  {a.body && <div className="mt-0.5 whitespace-pre-wrap rounded-lg bg-slate-50 p-2 text-xs text-slate-600 dark:bg-ink-950">{a.body}</div>}
                  <div className="text-xs text-slate-400">{fmtDateTime(a.created_at)}{a.campaign && ` · ${a.campaign.name}`}</div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </Drawer>
  )
}

function CopyBtn({ v }) {
  const [done, setDone] = useState(false)
  return <button title="Copy" className="ml-1 text-slate-400 hover:text-brand-700" onClick={() => { navigator.clipboard.writeText(v); setDone(true); setTimeout(() => setDone(false), 1200) }}>{done ? <span className="text-xs text-brand-700">copied</span> : <Copy className="h-3.5 w-3.5" />}</button>
}

function CompanyCard({ co }) {
  const [more, setMore] = useState(false)
  const Row = ({ icon: I, children }) => children ? <div className="flex gap-2"><I className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" /><div className="min-w-0">{children}</div></div> : null
  return (
    <div className="rounded-xl border border-slate-100 p-4 text-sm dark:border-ink-800">
      <div className="mb-3 flex items-center gap-3">
        {co.logo ? <img src={co.logo} alt="" referrerPolicy="no-referrer" className="h-10 w-10 rounded-lg border border-slate-100 object-contain" onError={(e) => { e.currentTarget.style.display = 'none' }} /> : <div className="grid h-10 w-10 place-items-center rounded-lg bg-slate-100"><Building2 className="h-5 w-5 text-slate-400" /></div>}
        <div className="min-w-0"><div className="font-bold">{co.name}</div>{co.tagline && <div className="truncate text-xs text-slate-500" title={co.tagline}>{co.tagline}</div>}</div>
      </div>
      <div className="grid gap-2">
        <Row icon={Globe}>{co.website && <a href={co.website} target="_blank" rel="noreferrer" className="text-brand-700">{co.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</a>}</Row>
        <Row icon={Phone}>{co.phone && <>{co.phone}<CopyBtn v={co.phone} /></>}</Row>
        <Row icon={Users}>{(co.size || co.employees_on_linkedin) && [co.size && `${co.size} employees`, co.employees_on_linkedin && `${co.employees_on_linkedin} on LinkedIn`].filter(Boolean).join(' · ')}</Row>
        <Row icon={Factory}>{co.industry}</Row>
        <Row icon={MapPin}>{co.headquarters && `HQ: ${co.headquarters}`}</Row>
        <Row icon={Calendar}>{co.founded && `Founded ${co.founded}`}</Row>
      </div>
      {co.about && <p className={`mt-3 whitespace-pre-wrap text-xs text-slate-600 dark:text-slate-400 ${more ? '' : 'line-clamp-3'}`}>{co.about}</p>}
      {co.about && <button className="text-xs font-semibold text-brand-700" onClick={() => setMore(!more)}>{more ? 'Show less' : 'Read more'}</button>}
      {co.specialties?.length > 0 && <div className="mt-3 flex flex-wrap gap-1">{co.specialties.slice(0, 24).map((x) => <span key={x} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600 dark:bg-ink-800 dark:text-slate-300">{x}</span>)}</div>}
      {co.linkedin_url && <a href={co.linkedin_url} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-brand-700">Company page on LinkedIn <ExternalLink className="h-3 w-3" /></a>}
    </div>
  )
}

/** Numbers found elsewhere (website, a call, a card), kept next to the LinkedIn one. */
function ExtraPhones({ c, save, busy }) {
  const [adding, setAdding] = useState(null)
  const list = c.extra_phones || []
  const add = async () => {
    if (!adding?.number?.trim()) return
    await save({ extra_phones: [...list, { number: adding.number.trim(), label: adding.label?.trim() || null }] }, 'Number added')
    setAdding(null)
  }
  return (
    <div className="col-span-2 space-y-1.5">
      {list.map((p, i) => (
        <div key={i} className="flex items-center gap-2"><Phone className="h-4 w-4 text-slate-400" />{p.number}{p.label && <span className="text-xs text-slate-500">({p.label})</span>}<CopyBtn v={p.number} />
          <button className="ml-auto text-slate-400 hover:text-red-600" title="Remove this number" disabled={busy} onClick={() => save({ extra_phones: list.filter((_, j) => j !== i) }, 'Number removed')}><X className="h-3.5 w-3.5" /></button></div>
      ))}
      {adding ? (
        <div className="flex gap-2">
          <input autoFocus className="input h-8 flex-1 text-sm" placeholder="Phone number" value={adding.number} onChange={(e) => setAdding({ ...adding, number: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && add()} />
          <input className="input h-8 w-28 text-sm" placeholder="Label (Office)" value={adding.label} onChange={(e) => setAdding({ ...adding, label: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && add()} />
          <button className="btn-primary btn-sm" disabled={busy || !adding.number.trim()} onClick={add}>Add</button>
          <button className="btn-ghost btn-sm" onClick={() => setAdding(null)}>Cancel</button>
        </div>
      ) : (
        <button className="flex items-center gap-1.5 text-xs font-semibold text-brand-700" onClick={() => setAdding({ number: '', label: '' })}><Plus className="h-3.5 w-3.5" />Add phone number</button>
      )}
    </div>
  )
}

/** Owner/admin: which sales team member looks after this lead. */
function AssignTo({ c, save }) {
  const [team, setTeam] = useState([])
  useEffect(() => { get('/users').then((u) => setTeam((u || []).filter((x) => x.active !== false && !x.email.endsWith('@peersleads.test')))).catch(() => {}) }, [])
  if (team.length < 2) return null
  return (
    <div className="flex items-center gap-2 text-sm">
      <UserCheck className="h-4 w-4 text-slate-400" /><span className="text-slate-500">Assigned to</span>
      <Select className="input w-56" value={c.assigned_to || ''} onChange={(e) => save({ assigned_to: e.target.value ? Number(e.target.value) : null }, e.target.value ? 'Lead assigned' : 'Lead unassigned')}>
        <option value="">Nobody</option>
        {team.map((u) => <option key={u.id} value={u.id}>{u.name}{u.role === 'owner' ? ' (owner)' : ''}</option>)}
      </Select>
    </div>
  )
}
