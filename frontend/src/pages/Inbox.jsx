import { Fragment, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Mail, ClipboardCheck, Search, Archive, ArchiveRestore, Flame, Sparkles, Send, Check, X, RefreshCw, AlarmClock, Tag, UserCircle2, KanbanSquare, FlaskConical, ExternalLink, Inbox as InboxIcon } from 'lucide-react'
import { Linkedin } from '../components/icons'
import { get, post, put, qs, fmtDateTime, fullName, timeAgo } from '../lib/api'
import { useAuth } from '../lib/auth'
import { Avatar, Badge, Empty, Loading, Modal, Spinner, StatusBadge, AccountPicker, cx, label, useAction } from '../components/ui'

const CATS = ['interested', 'question', 'objection', 'conversation', 'not_interested', 'out_of_office', 'needs_answer']

function Thread({ id, onChanged, users, stages }) {
  const [c, setC] = useState(null)
  const [text, setText] = useState('')
  const [draftEdit, setDraftEdit] = useState(null)
  const [rem, setRem] = useState(null)
  const [simOpen, setSimOpen] = useState(false)
  const [simText, setSimText] = useState('')
  const [run, busy] = useAction()
  const endRef = useRef(null)
  const load = async () => { const d = await get(`/conversations/${id}`); setC(d); const dr = d.messages.find((m) => m.status === 'pending_approval'); setDraftEdit(dr ? dr.body : null) }
  useEffect(() => { setC(null); load() }, [id])
  useEffect(() => { endRef.current?.scrollIntoView() }, [c?.messages?.length])
  if (!c) return <Loading />
  const draft = c.messages.find((m) => m.status === 'pending_approval')
  const visible = c.messages.filter((m) => m.status === 'sent' || m.status === 'failed')
  const upd = async (patch, msg) => { const d = await run(() => put(`/conversations/${id}`, patch), msg); setC(d); onChanged() }

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-3 dark:border-ink-800">
        <Avatar name={fullName(c.contact)} size="h-10 w-10 text-sm" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 font-bold">{fullName(c.contact)}{c.hot && <Flame className="h-4 w-4 text-orange-500" />}{c.category && <StatusBadge status={c.category} />}</div>
          <div className="truncate text-xs text-slate-500">{c.contact.headline} · via {c.linkedin_account?.name}{c.campaign && ` · ${c.campaign.name}`}</div>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {c.contact.linkedin_url && <a className="btn-ghost btn-sm" href={c.contact.linkedin_url} target="_blank" rel="noreferrer" title="LinkedIn profile"><ExternalLink className="h-4 w-4" /></a>}
          <button className={cx('btn-ghost btn-sm', c.hot && 'text-orange-600')} onClick={() => upd({ hot: !c.hot }, c.hot ? 'Unmarked' : 'Marked as hot lead')} title="Hot lead"><Flame className="h-4 w-4" /></button>
          <button className="btn-ghost btn-sm" onClick={() => setRem({ type: 'reminder', details: '', scheduled_for: (() => { const x = new Date(Date.now() + 86400000 * 2); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16) })() })} title="Reminder"><AlarmClock className="h-4 w-4" /></button>
          <button className="btn-ghost btn-sm" onClick={() => upd({ archived: !c.archived }, c.archived ? 'Moved to inbox' : 'Archived')} title="Archive">{c.archived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}</button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/50 px-5 py-2 text-xs dark:border-ink-800 dark:bg-ink-950/30">
        <span className="flex items-center gap-1"><Tag className="h-3.5 w-3.5 text-slate-400" /><select className="rounded-md border border-slate-200 bg-white px-1.5 py-1 dark:border-ink-800 dark:bg-ink-900" value={c.category || ''} onChange={(e) => upd({ category: e.target.value || null })}><option value="">Category…</option>{CATS.map((k) => <option key={k} value={k}>{label(k)}</option>)}</select></span>
        <span className="flex items-center gap-1"><KanbanSquare className="h-3.5 w-3.5 text-slate-400" /><select className="rounded-md border border-slate-200 bg-white px-1.5 py-1 dark:border-ink-800 dark:bg-ink-900" value={c.pipeline_stage_id || ''} onChange={(e) => upd({ pipeline_stage_id: e.target.value ? Number(e.target.value) : null }, 'Pipeline stage updated')}><option value="">No pipeline stage</option>{stages.map((s) => <option key={s.id} value={s.id}>{s.board} · {s.name}</option>)}</select></span>
        {users.length > 0 && <span className="flex items-center gap-1"><UserCircle2 className="h-3.5 w-3.5 text-slate-400" /><select className="rounded-md border border-slate-200 bg-white px-1.5 py-1 dark:border-ink-800 dark:bg-ink-900" value={c.assigned_to || ''} onChange={(e) => upd({ assigned_to: e.target.value ? Number(e.target.value) : null }, 'Assigned')}><option value="">Unassigned</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></span>}
        <span className="flex items-center gap-1">Lead:<select className="rounded-md border border-slate-200 bg-white px-1.5 py-1 dark:border-ink-800 dark:bg-ink-900" value={c.contact.lead_status} onChange={(e) => upd({ lead_status: e.target.value }, 'Lead status updated')}>{['new', 'contacted', 'replied', 'interested', 'not_interested', 'meeting', 'won', 'lost'].map((k) => <option key={k} value={k}>{label(k)}</option>)}</select></span>
        <input className="w-40 rounded-md border border-slate-200 bg-white px-1.5 py-1 dark:border-ink-800 dark:bg-ink-900" placeholder="Tags, comma separated" defaultValue={(c.tags || []).join(', ')} key={c.id} onBlur={(e) => { const tags = e.target.value.split(',').map((t) => t.trim()).filter(Boolean); if (tags.join() !== (c.tags || []).join()) upd({ tags }, 'Tags saved') }} />
        {c.reminders?.length > 0 && <Badge color="blue"><AlarmClock className="h-3 w-3" />{c.reminders.length} reminder</Badge>}
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4 scroll-thin">
        {visible.map((m, i) => (
          <Fragment key={m.id}>
          {dayOf(m) !== dayOf(visible[i - 1]) && (
            <div className="my-2 flex justify-center"><span className="rounded-full bg-slate-100 px-3 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-ink-800 dark:text-slate-400">{dayLabel(m)}</span></div>
          )}
          <div className={cx('flex', m.direction === 'out' ? 'justify-end' : 'justify-start')}>
            <div className={cx('max-w-[75%] rounded-2xl px-4 py-2.5 text-sm', m.direction === 'out' ? 'rounded-br-md bg-brand-700 text-white' : 'rounded-bl-md bg-slate-100 dark:bg-ink-800')}>
              {m.subject && <div className="mb-1 text-xs font-bold opacity-80">{m.subject}</div>}
              <div className="whitespace-pre-wrap">{m.body}</div>
              <div className={cx('mt-1 text-[10px]', m.direction === 'out' ? 'text-brand-100' : 'text-slate-400')}>{fmtDateTime(m.sent_at || m.created_at)}{m.sender?.name && ` · ${m.sender.name}`}{m.ai_generated && ' · AI draft approved'}</div>
            </div>
          </div>
          </Fragment>
        ))}
        <div ref={endRef} />
      </div>

      {draft && (
        <div className="mx-5 mb-3 rounded-2xl border border-violet-200 bg-violet-50/70 p-3 dark:border-violet-900 dark:bg-violet-900/20">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-violet-800 dark:text-violet-200"><Sparkles className="h-3.5 w-3.5" />AI drafted a reply{c.category && ` for a "${label(c.category)}" message`}. Nothing is sent until you approve.</div>
          <textarea className="input min-h-20 bg-white" value={draftEdit ?? ''} onChange={(e) => setDraftEdit(e.target.value)} />
          <div className="mt-2 flex flex-wrap gap-2">
            <button className="btn-primary btn-sm" disabled={busy} onClick={async () => { const d = await run(() => post(`/messages/${draft.id}/approve`, { body: draftEdit }), 'Reply sent'); setC(d); setDraftEdit(null); onChanged() }}><Check className="h-3.5 w-3.5" />Approve & send</button>
            <button className="btn-secondary btn-sm" disabled={busy} onClick={async () => { const d = await run(() => post(`/conversations/${id}/regenerate`), 'New draft written'); setC(d); setDraftEdit(d.messages.find((m) => m.status === 'pending_approval')?.body); }}><RefreshCw className="h-3.5 w-3.5" />Rewrite</button>
            <button className="btn-ghost btn-sm" disabled={busy} onClick={async () => { await run(() => post(`/messages/${draft.id}/reject`), 'Draft discarded'); load(); onChanged() }}><X className="h-3.5 w-3.5" />Discard</button>
          </div>
        </div>
      )}

      <div className="border-t border-slate-100 p-4 dark:border-ink-800">
        <div className="flex gap-2">
          <textarea className="input min-h-11 flex-1" rows={2} placeholder={`Reply to ${c.contact.first_name || 'them'}…`} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={async (e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && text.trim()) { const d = await run(() => post(`/conversations/${id}/reply`, { body: text }), 'Sent'); setC(d); setText(''); onChanged() }
          }} />
          <div className="flex flex-col gap-1">
            <button className="btn-primary" disabled={busy || !text.trim()} onClick={async () => { const d = await run(() => post(`/conversations/${id}/reply`, { body: text }), 'Sent'); setC(d); setText(''); onChanged() }}>{busy ? <Spinner /> : <Send className="h-4 w-4" />}Send</button>
            {!draft && <button className="btn-ghost btn-sm" disabled={busy} onClick={async () => { const d = await run(() => post(`/conversations/${id}/regenerate`), 'AI draft ready'); setC(d); setDraftEdit(d.messages.find((m) => m.status === 'pending_approval')?.body) }}><Sparkles className="h-3.5 w-3.5" />AI draft</button>}
          </div>
        </div>
        <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
          <span>Ctrl + Enter to send</span>
          {users.length > 0 && <button className="flex items-center gap-1 hover:text-brand-700" onClick={() => setSimOpen(true)}><FlaskConical className="h-3 w-3" />Test: pretend {c.contact.first_name} replied</button>}
        </div>
      </div>

      <Modal open={!!rem} onClose={() => setRem(null)} title="Reminder or scheduled message" size="sm" footer={<button className="btn-primary" onClick={async () => { await run(() => post('/reminders', { conversation_id: id, ...rem, scheduled_for: new Date(rem.scheduled_for).toISOString() }), rem.type === 'reminder' ? 'Reminder set' : 'Message scheduled'); setRem(null); load() }}>Save</button>}>
        {rem && (
          <div className="space-y-3">
            <select className="input" value={rem.type} onChange={(e) => setRem({ ...rem, type: e.target.value })}><option value="reminder">Remind me to follow up</option><option value="scheduled_message">Send this message later</option></select>
            <input type="datetime-local" className="input" value={rem.scheduled_for} onChange={(e) => setRem({ ...rem, scheduled_for: e.target.value })} />
            <textarea className="input min-h-24" placeholder={rem.type === 'reminder' ? 'What to do' : 'Message to send'} value={rem.details} onChange={(e) => setRem({ ...rem, details: e.target.value })} />
          </div>
        )}
      </Modal>
      <Modal open={simOpen} onClose={() => setSimOpen(false)} title="Test the reply flow" subtitle="Adds an incoming message as if the lead wrote it. Useful to try the AI assistant. Nothing is sent." size="sm" footer={<button className="btn-primary" disabled={!simText} onClick={async () => { const d = await run(() => post(`/conversations/${id}/simulate-reply`, { body: simText }), 'Test reply added'); setC(d); setDraftEdit(d.messages.find((m) => m.status === 'pending_approval')?.body ?? null); setSimOpen(false); setSimText(''); onChanged() }}>Add reply</button>}>
        <div className="mb-2 flex flex-wrap gap-1">{['Sure, happy to talk. When works?', 'How much does it cost?', 'We already use another network.', 'Not interested, thanks.', 'I am on vacation until Monday.'].map((t) => <button key={t} className="btn-secondary btn-sm" onClick={() => setSimText(t)}>{t}</button>)}</div>
        <textarea className="input min-h-20" value={simText} onChange={(e) => setSimText(e.target.value)} />
      </Modal>
    </div>
  )
}

export default function Inbox() {
  const [params, setParams] = useSearchParams()
  const { user } = useAuth()
  const [tab, setTab] = useState(params.get('tab') || 'linkedin')
  const [box, setBox] = useState('inbox')
  const [filter, setFilter] = useState(params.get('filter') || 'all')
  const [f, setF] = useState({ category: '', campaign_id: '', account_id: '', tag: '', mine: false, hot: false })
  const [search, setSearch] = useState('')
  const [data, setData] = useState(null)
  const [counts, setCounts] = useState({})
  const [active, setActive] = useState(params.get('c') ? Number(params.get('c')) : null)
  const [campaigns, setCampaigns] = useState([])
  const [users, setUsers] = useState([])
  const [stages, setStages] = useState([])

  const load = async () => {
    const [d, c] = await Promise.all([get(`/inbox${qs({ tab, archived: box === 'archived' ? 1 : '', filter, search, ...f, mine: f.mine ? 1 : '', hot: f.hot ? 1 : '' })}`), get('/inbox/counts')])
    setData(d); setCounts(c)
  }
  useEffect(() => { const t = setTimeout(load, search ? 250 : 0); return () => clearTimeout(t) }, [tab, box, filter, search, f])
  useEffect(() => {
    get('/campaigns?status=all').then((r) => setCampaigns(r.campaigns))
    get('/users').then(setUsers).catch(() => setUsers([]))
    get('/pipeline/boards').then((bs) => setStages(bs.flatMap((b) => b.stages.map((s) => ({ ...s, board: b.name })))))
    const h = () => load()
    window.addEventListener('pl:refresh', h)
    const t = setInterval(load, 15000)
    return () => { window.removeEventListener('pl:refresh', h); clearInterval(t) }
  }, [])
  const items = data?.data || []

  return (
    <div className="mx-auto flex h-[calc(100vh-7.5rem)] max-w-[1500px] flex-col">
      <div className="mb-3 flex flex-wrap items-center gap-4">
        <h1 className="text-xl font-bold">Inbox</h1>
        <div className="flex gap-1">
          {[['linkedin', 'LinkedIn', Linkedin, counts.linkedin_unread], ['email', 'Email', Mail, counts.email_unread], ['approve', 'Replies to approve', ClipboardCheck, counts.approve]].map(([v, l, I, n]) => (
            <button key={v} onClick={() => { setTab(v); setParams({ tab: v }); setActive(null) }} className={cx('tab flex items-center gap-1.5', tab === v && 'tab-active')}><I className="h-4 w-4" />{l}{n > 0 && <span className="rounded-full bg-amber-400 px-1.5 text-[10px] font-bold text-ink-950">{n}</span>}</button>
          ))}
        </div>
      </div>
      <div className="card mb-3 flex flex-wrap items-center gap-2 p-2.5">
        <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-ink-950">{[['inbox', 'Inbox'], ['archived', 'Archived']].map(([v, l]) => <button key={v} onClick={() => setBox(v)} className={cx('pill', box === v && 'pill-active')}>{l}</button>)}</div>
        <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-ink-950">{[['all', 'All'], ['unread', 'Unread'], ['needs_reply', 'Needs your reply'], ['waiting', 'Waiting for their reply'], ['replied', 'Has replied']].map(([v, l]) => <button key={v} onClick={() => setFilter(v)} className={cx('pill', filter === v && 'pill-active')}>{l}</button>)}</div>
        <div className="relative min-w-52 flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input className="input pl-9" placeholder="Search by name, company or message…" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <select className="input w-40" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}><option value="">Any status</option>{CATS.map((k) => <option key={k} value={k}>{label(k)}</option>)}</select>
        <AccountPicker className="w-44" value={f.account_id} onChange={(v) => setF({ ...f, account_id: v })} />
        <select className="input w-44" value={f.campaign_id} onChange={(e) => setF({ ...f, campaign_id: e.target.value })}><option value="">Any campaign</option>{campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <input className="input w-28" placeholder="Tag" value={f.tag} onChange={(e) => setF({ ...f, tag: e.target.value })} />
        <button className={cx('btn-secondary btn-sm', f.mine && 'border-brand-500 text-brand-700')} onClick={() => setF({ ...f, mine: !f.mine })}><UserCircle2 className="h-3.5 w-3.5" />Assigned to me</button>
        <button className={cx('btn-secondary btn-sm', f.hot && 'border-orange-400 text-orange-600')} onClick={() => setF({ ...f, hot: !f.hot })}><Flame className="h-3.5 w-3.5" />Hot</button>
      </div>
      <div className="card flex min-h-0 flex-1 overflow-hidden">
        <div className="w-96 shrink-0 overflow-y-auto border-r border-slate-100 scroll-thin dark:border-ink-800">
          {!data ? <Loading /> : items.length === 0 ? <Empty icon={InboxIcon} title={tab === 'approve' ? 'Nothing to approve' : 'No messages yet'} text={tab === 'approve' ? 'AI drafts show up here when leads reply.' : 'New replies from your campaigns land here.'} /> : items.map((c) => {
            const last = c.last_message
            return (
              <button key={c.id} onClick={() => setActive(c.id)} className={cx('flex w-full gap-3 border-b border-slate-100 px-4 py-3 text-left dark:border-ink-800', active === c.id ? 'bg-brand-50 dark:bg-ink-800' : 'hover:bg-slate-50 dark:hover:bg-ink-800/50')}>
                <div className="relative"><Avatar name={fullName(c.contact)} />{c.unread && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-brand-500" />}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2"><span className={cx('truncate text-sm', c.unread ? 'font-bold' : 'font-semibold')}>{fullName(c.contact)}</span><span className="shrink-0 text-[10px] text-slate-400">{timeAgo(c.last_message_at)}</span></div>
                  <div className="truncate text-xs text-slate-500">{c.contact?.job_title}{c.contact?.company && ` · ${c.contact.company}`}</div>
                  <div className="mt-1 truncate text-xs text-slate-600 dark:text-slate-400">{last?.status === 'pending_approval' ? <span className="font-semibold text-violet-700">AI draft waiting · </span> : last?.direction === 'out' ? 'You: ' : ''}{last?.body}</div>
                  <div className="mt-1 flex flex-wrap gap-1">{c.hot && <Badge color="amber"><Flame className="h-3 w-3" />Hot</Badge>}{c.category && <StatusBadge status={c.category} />}{c.stage && <span className="badge text-white" style={{ background: c.stage.color }}>{c.stage.name}</span>}{c.waiting_on === 'you' && <Badge color="red">Needs reply</Badge>}</div>
                </div>
              </button>
            )
          })}
        </div>
        <div className="min-w-0 flex-1">
          {active ? <Thread id={active} onChanged={load} users={users.length ? users : [user]} stages={stages} /> : <Empty icon={InboxIcon} title="Pick a conversation" text="Replies, AI drafts and the full message history show here." />}
        </div>
      </div>
    </div>
  )
}

/* WhatsApp-style day separators in a chat: Today, Yesterday, then the date. */
const dayOf = (m) => (m ? new Date(m.sent_at || m.created_at).toDateString() : null)
function dayLabel(m) {
  const d = new Date(m.sent_at || m.created_at)
  const today = new Date(); const y = new Date(); y.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return 'Today'
  if (d.toDateString() === y.toDateString()) return 'Yesterday'
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(d.getFullYear() !== today.getFullYear() && { year: 'numeric' }) })
}
