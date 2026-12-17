import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { BookOpen, Globe, Sparkles, Plus, Trash2, Send, RotateCcw, Users, Ban, PenLine, MessageSquareReply, FlaskConical, Info } from 'lucide-react'
import { Linkedin } from '../components/icons'
import { get, post, put, del } from '../lib/api'
import { Avatar, Badge, Confirm, Empty, Field, Loading, Modal, PageHeader, Segmented, StatusBadge, Tabs, Toggle, cx, label, useAction } from '../components/ui'
import DncManager from '../components/DncManager'

const GOALS = [['book_meeting', 'Book a meeting'], ['get_phone_number', 'Get their phone number'], ['get_email_address', 'Get their email address'], ['send_a_resource', 'Send a resource'], ['reach_the_right_person', 'Reach the right person'], ['invite_to_peers_global_unity', 'Invite to join Peers Global Unity'], ['custom', 'Something else']]
const ACTIONS = [['share_link', 'Share my booking link'], ['suggest_times', 'Suggest a few times'], ['ask_times', 'Ask when suits them']]

function PairList({ items, onChange, qLabel, aLabel, addLabel }) {
  return (
    <div className="space-y-2">
      {items.map((it, i) => (
        <div key={i} className="grid gap-2 rounded-xl border border-slate-200 p-3 md:grid-cols-[1fr_1.5fr_auto] dark:border-ink-800">
          <input className="input" placeholder={qLabel} value={it.q || ''} onChange={(e) => onChange(items.map((x, j) => j === i ? { ...x, q: e.target.value } : x))} />
          <textarea className="input min-h-10" rows={1} placeholder={aLabel} value={it.a || ''} onChange={(e) => onChange(items.map((x, j) => j === i ? { ...x, a: e.target.value } : x))} />
          <button className="btn-ghost btn-sm text-red-600" onClick={() => onChange(items.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>
        </div>
      ))}
      <button className="btn-secondary btn-sm" onClick={() => onChange([...items, { q: '', a: '' }])}><Plus className="h-3.5 w-3.5" />{addLabel}</button>
    </div>
  )
}

function InfoTab({ kb, set, run, busy }) {
  const [url, setUrl] = useState(kb.website || '')
  return (
    <div className="space-y-5">
      <div className="card p-4">
        <div className="mb-2 flex items-center gap-2 font-bold"><Globe className="h-4 w-4 text-brand-700" />Fill this in from your website</div>
        <div className="flex gap-2">
          <input className="input" placeholder="peersglobal.com" value={url} onChange={(e) => setUrl(e.target.value)} />
          <button className="btn-primary shrink-0" disabled={busy || !url} onClick={async () => {
            const d = await run(() => post('/knowledge-bases/read-website', { url }))
            if (d?.error) throw new Error(d.error)
            set({ website: url, ...Object.fromEntries(Object.entries(d).filter(([, v]) => v && (!Array.isArray(v) || v.length))) })
          }}>{busy ? 'Reading…' : <><Sparkles className="h-4 w-4" />Read website</>}</button>
        </div>
        <p className="hint">The local AI reads the page and drafts the fields below. Check and edit them before saving.</p>
      </div>
      <div className="card space-y-4 p-4">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Knowledge base name"><input className="input" value={kb.name || ''} onChange={(e) => set({ name: e.target.value })} /></Field>
          <Field label="Company name"><input className="input" value={kb.company_name || ''} onChange={(e) => set({ company_name: e.target.value })} /></Field>
        </div>
        <Field label="Who you help" hint="Your ideal customers, e.g. founders and CEOs of growing companies in India and the Gulf."><textarea className="input min-h-20" value={kb.who_you_help || ''} onChange={(e) => set({ who_you_help: e.target.value })} /></Field>
        <Field label="What you offer"><textarea className="input min-h-20" value={kb.what_you_sell || ''} onChange={(e) => set({ what_you_sell: e.target.value })} /></Field>
        <Field label="Why people choose you"><textarea className="input min-h-20" value={kb.value_proposition || ''} onChange={(e) => set({ value_proposition: e.target.value })} /></Field>
        <Field label="Proof points" hint="Numbers, clients, results. The AI may mention these."><textarea className="input min-h-16" value={kb.proof_points || ''} onChange={(e) => set({ proof_points: e.target.value })} /></Field>
      </div>
      <div className="card p-4">
        <div className="mb-2 font-bold">Common questions</div>
        <PairList items={kb.faqs || []} onChange={(faqs) => set({ faqs })} qLabel="Question, e.g. How much does it cost?" aLabel="Your answer" addLabel="Add question" />
      </div>
    </div>
  )
}

function StyleTab({ kb, set, run, busy, accounts }) {
  const ws = kb.writing_style || {}
  const s = (patch) => set({ writing_style: { ...ws, ...patch } })
  const [acc, setAcc] = useState('')
  return (
    <div className="space-y-5">
      <div className="card flex flex-wrap items-center gap-3 p-4">
        <Sparkles className="h-5 w-5 text-violet-600" />
        <div className="min-w-0 flex-1"><div className="font-bold">Learn from messages you sent</div><div className="text-xs text-slate-500">The AI studies your last 50 sent messages and fills in your style.</div></div>
        <select className="input w-52" value={acc} onChange={(e) => setAcc(e.target.value)}><option value="">All accounts</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        <button className="btn-secondary" disabled={busy} onClick={async () => { const d = await run(() => post('/knowledge-bases/learn-style', { account_id: acc || null })); if (d?.error) throw new Error(d.error); s(d) }}>Learn my style</button>
      </div>
      <div className="card space-y-4 p-4">
        <Field label="Tone"><Segmented value={ws.tone || 'friendly'} onChange={(v) => s({ tone: v })} options={['friendly', 'professional', 'formal']} /></Field>
        <Field label="Length"><Segmented value={ws.length || 'short'} onChange={(v) => s({ length: v })} options={['short', 'medium', 'long']} /></Field>
        <Field label="Personalisation"><Segmented value={ws.personalisation || 'medium'} onChange={(v) => s({ personalisation: v })} options={['light', 'medium', 'deep']} /></Field>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="How you usually open"><input className="input" placeholder="Hi {first_name}," value={ws.open || ''} onChange={(e) => s({ open: e.target.value })} /></Field>
          <Field label="How you usually sign off"><input className="input" placeholder="Cheers, Jay" value={ws.end || ''} onChange={(e) => s({ end: e.target.value })} /></Field>
          <Field label="Words to use"><input className="input" value={ws.use_words || ''} onChange={(e) => s({ use_words: e.target.value })} /></Field>
          <Field label="Words to avoid"><input className="input" placeholder="synergy, circle back" value={ws.avoid_words || ''} onChange={(e) => s({ avoid_words: e.target.value })} /></Field>
          <Field label="Do"><textarea className="input min-h-16" placeholder="Ask one question at a time" value={ws.do || ''} onChange={(e) => s({ do: e.target.value })} /></Field>
          <Field label="Don't"><textarea className="input min-h-16" placeholder="Don't pitch in the first message" value={ws.dont || ''} onChange={(e) => s({ dont: e.target.value })} /></Field>
        </div>
        <Field label="Never say" hint="Claims or topics the AI must avoid."><textarea className="input min-h-16" value={kb.never_say || ''} onChange={(e) => set({ never_say: e.target.value })} /></Field>
      </div>
    </div>
  )
}

function RepliesTab({ kb, set }) {
  return (
    <div className="space-y-5">
      <div className="card space-y-4 p-4">
        <Toggle checked={!!kb.reply_assistant_enabled} onChange={(v) => set({ reply_assistant_enabled: v })} label="AI reply assistant" description="When a lead replies, the AI sorts the reply and writes a draft for you to approve in the Inbox. Nothing is sent without your approval." />
        <Field label="Which replies"><Segmented value={kb.reply_scope || 'campaign'} onChange={(v) => set({ reply_scope: v })} options={[{ value: 'campaign', label: 'Replies to campaigns' }, { value: 'all', label: 'All LinkedIn messages' }]} /></Field>
        <Toggle checked={!!kb.send_to_slack} onChange={(v) => set({ send_to_slack: v })} label="Also post drafts to Slack" description="Needs the Slack integration." />
      </div>
      <div className="card space-y-4 p-4">
        <div className="font-bold">What should conversations lead to?</div>
        <div className="grid gap-2 md:grid-cols-3">{GOALS.map(([v, l]) => <button key={v} onClick={() => set({ goal: v })} className={cx('rounded-xl border p-3 text-left text-sm font-semibold', kb.goal === v ? 'border-brand-500 bg-brand-50 text-brand-800 dark:bg-ink-800' : 'border-slate-200 dark:border-ink-800')}>{l}</button>)}</div>
        {kb.goal === 'custom' && <Field label="Describe the goal"><textarea className="input min-h-16" value={kb.goal_custom || ''} onChange={(e) => set({ goal_custom: e.target.value })} /></Field>}
        <Field label="The conversation is done when…"><input className="input" placeholder="They have booked a call" value={kb.done_when || ''} onChange={(e) => set({ done_when: e.target.value })} /></Field>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Booking link"><input className="input" placeholder="https://calendly.com/…" value={kb.booking_link || ''} onChange={(e) => set({ booking_link: e.target.value })} /></Field>
          <Field label="When someone is interested"><select className="input" value={kb.interested_action || 'share_link'} onChange={(e) => set({ interested_action: e.target.value })}>{ACTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        </div>
      </div>
      <div className="card p-4">
        <div className="mb-1 font-bold">Handling objections</div>
        <p className="mb-3 text-xs text-slate-500">Tell the AI how you answer common pushback.</p>
        <PairList items={kb.objections || []} onChange={(objections) => set({ objections })} qLabel="If they say… e.g. We already have a network" aLabel="You answer…" addLabel="Add objection" />
      </div>
    </div>
  )
}

function TestTab({ kb }) {
  const [lead, setLead] = useState({ first_name: 'Alex', last_name: 'Morgan', job_title: 'Founder & CEO', company: 'Northwind Logistics' })
  const [history, setHistory] = useState([{ direction: 'out', body: `Hi Alex, thanks for connecting! I help founders like you meet other business owners through ${kb.company_name || 'our network'}. Open to a quick chat?` }])
  const [text, setText] = useState('')
  const [cat, setCat] = useState(null)
  const [run, busy] = useAction()
  const send = async (body) => {
    const h = [...history, { direction: 'in', body }]
    setHistory(h); setText('')
    const r = await run(() => post('/knowledge-bases/test-reply', { kb, history: h, lead }))
    setCat(r.category)
    setHistory([...h, { direction: 'out', body: r.reply, ai: true }])
  }
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_280px]">
      <div className="card flex h-[560px] flex-col">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-ink-800"><div className="font-bold">Practice chat</div><button className="btn-ghost btn-sm" onClick={() => { setHistory(history.slice(0, 1)); setCat(null) }}><RotateCcw className="h-3.5 w-3.5" />Restart</button></div>
        <div className="flex-1 space-y-3 overflow-y-auto p-4 scroll-thin">
          {history.map((m, i) => (
            <div key={i} className={cx('flex', m.direction === 'out' ? 'justify-end' : 'justify-start')}>
              <div className={cx('max-w-[80%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm', m.direction === 'out' ? 'rounded-br-md bg-brand-700 text-white' : 'rounded-bl-md bg-slate-100 dark:bg-ink-800')}>{m.body}{m.ai && <div className="mt-1 text-[10px] text-brand-100">AI draft</div>}</div>
            </div>
          ))}
          {busy && <div className="text-xs text-slate-400">AI is writing…</div>}
        </div>
        <div className="border-t border-slate-100 p-3 dark:border-ink-800">
          <div className="mb-2 flex flex-wrap gap-1">{['Sounds good, tell me more', 'What does it cost?', 'We already have a network', 'Not interested', 'Out of office until Monday'].map((t) => <button key={t} className="btn-secondary btn-sm" disabled={busy} onClick={() => send(t)}>{t}</button>)}</div>
          <div className="flex gap-2"><input className="input" placeholder={`Write as ${lead.first_name}…`} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && text.trim() && send(text)} /><button className="btn-primary" disabled={busy || !text.trim()} onClick={() => send(text)}><Send className="h-4 w-4" /></button></div>
        </div>
      </div>
      <div className="space-y-4">
        <div className="card space-y-3 p-4">
          <div className="font-bold">Pretend lead</div>
          {['first_name', 'last_name', 'job_title', 'company'].map((k) => <Field key={k} label={label(k)}><input className="input" value={lead[k]} onChange={(e) => setLead({ ...lead, [k]: e.target.value })} /></Field>)}
        </div>
        {cat && <div className="card p-4 text-sm"><div className="mb-1 text-xs font-semibold text-slate-500">Last reply sorted as</div><StatusBadge status={cat} /></div>}
        <div className="flex gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-500 dark:bg-ink-900"><Info className="h-4 w-4 shrink-0" />This uses the knowledge base as it is on screen, including unsaved edits. Nothing is sent.</div>
      </div>
    </div>
  )
}

function KbEditor({ accounts }) {
  const [kbs, setKbs] = useState(null)
  const [id, setId] = useState(null)
  const [kb, setKb] = useState(null)
  const [dirty, setDirty] = useState(false)
  const [sub, setSub] = useState('info')
  const [confirm, setConfirm] = useState(false)
  const [run, busy] = useAction()
  const loadList = async (select) => { const l = await get('/knowledge-bases'); setKbs(l); const pick = select || id || l[0]?.id; setId(pick) }
  useEffect(() => { loadList() }, [])
  useEffect(() => { if (id) get(`/knowledge-bases/${id}`).then((k) => { setKb(k); setDirty(false) }) }, [id])
  const set = (patch) => { setKb((k) => ({ ...k, ...patch })); setDirty(true) }
  if (!kbs) return <Loading />
  if (!kbs.length) return <div className="card"><Empty icon={BookOpen} title="No knowledge base" action={<button className="btn-primary" onClick={async () => { const k = await run(() => post('/knowledge-bases', { name: 'Main knowledge base' })); loadList(k.id) }}>Create one</button>} /></div>
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <select className="input w-64" value={id || ''} onChange={(e) => setId(Number(e.target.value))}>{kbs.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select>
        <button className="btn-secondary" onClick={async () => { const k = await run(() => post('/knowledge-bases', { name: `Knowledge base ${kbs.length + 1}` }), 'Created'); loadList(k.id) }}><Plus className="h-4 w-4" />New</button>
        {kbs.length > 1 && <button className="btn-ghost text-red-600" onClick={() => setConfirm(true)}><Trash2 className="h-4 w-4" /></button>}
        <div className="ml-auto flex items-center gap-2">
          {dirty && <span className="text-xs font-semibold text-amber-600">Unsaved changes</span>}
          <button className="btn-primary" disabled={busy || !dirty} onClick={async () => { const k = await run(() => put(`/knowledge-bases/${id}`, kb), 'Knowledge base saved'); setKb({ ...kb, ...k }); setDirty(false); loadList(id) }}>Save</button>
        </div>
      </div>
      <Segmented value={sub} onChange={setSub} options={[{ value: 'info', label: 'Info' }, { value: 'style', label: 'Writing style' }, { value: 'replies', label: 'Replies' }, { value: 'test', label: 'Test replies' }]} />
      <div className="mt-4">
        {!kb ? <Loading /> : sub === 'info' ? <InfoTab key={kb.id} kb={kb} set={set} run={run} busy={busy} /> : sub === 'style' ? <StyleTab kb={kb} set={set} run={run} busy={busy} accounts={accounts} /> : sub === 'replies' ? <RepliesTab kb={kb} set={set} /> : <TestTab kb={kb} />}
      </div>
      <Confirm open={confirm} danger title={`Delete "${kb?.name}"?`} text="Accounts using it will have no knowledge base." confirmLabel="Delete" busy={busy} onClose={() => setConfirm(false)} onConfirm={async () => { await run(() => del(`/knowledge-bases/${id}`), 'Deleted'); setConfirm(false); setId(null); setKb(null); loadList(kbs.find((k) => k.id !== id)?.id) }} />
    </div>
  )
}

function Profiles({ accounts, reload }) {
  const [kbs, setKbs] = useState([])
  const [run] = useAction()
  const nav = useNavigate()
  useEffect(() => { get('/knowledge-bases').then(setKbs) }, [])
  if (!accounts) return <Loading />
  return (
    <div>
      <p className="mb-3 text-sm text-slate-500">Pick which knowledge base each LinkedIn profile uses when the AI writes messages and replies.</p>
      <div className="card overflow-hidden">
        {accounts.length === 0 ? <Empty icon={Linkedin} title="No LinkedIn accounts" text="Add an account first." action={<button className="btn-primary" onClick={() => nav('/linkedin-accounts')}>LinkedIn accounts</button>} /> : (
          <table className="table">
            <thead><tr><th>Profile</th><th>Status</th><th>Knowledge base</th></tr></thead>
            <tbody>{accounts.map((a) => (
              <tr key={a.id}>
                <td><div className="flex items-center gap-2"><Avatar name={a.name} /><div><div className="font-semibold">{a.name}</div><div className="text-xs text-slate-500">{a.headline}</div></div></div></td>
                <td><StatusBadge status={a.status} /></td>
                <td><select className="input w-64" value={a.knowledge_base_id || ''} onChange={async (e) => { await run(() => put(`/linkedin-accounts/${a.id}`, { knowledge_base_id: e.target.value ? Number(e.target.value) : null }), 'Saved'); reload() }}><option value="">None</option>{kbs.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
    </div>
  )
}

export default function KnowledgeBase() {
  const params = useParams()
  const nav = useNavigate()
  const tab = params['*'] || 'kb'
  const [accounts, setAccounts] = useState(null)
  const loadAccounts = () => get('/linkedin-accounts').then(setAccounts)
  useEffect(() => { loadAccounts() }, [])
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Knowledge base" subtitle="What the AI knows about your company, how you write, and how it should answer replies." icon={BookOpen} />
      <Tabs value={tab} onChange={(v) => nav(v === 'kb' ? '/knowledge-base' : `/knowledge-base/${v}`)} className="mb-4" tabs={[{ value: 'kb', label: 'Knowledge base', icon: PenLine }, { value: 'profiles', label: 'Profiles', icon: Users }, { value: 'dnc', label: 'Do-not-contact list', icon: Ban }]} />
      {tab === 'profiles' ? <Profiles accounts={accounts} reload={loadAccounts} /> : tab === 'dnc' ? <DncManager /> : <KbEditor accounts={accounts || []} />}
    </div>
  )
}
