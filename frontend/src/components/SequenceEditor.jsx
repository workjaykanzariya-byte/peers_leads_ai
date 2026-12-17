import { useEffect, useState } from 'react'
import { Eye, UserPlus, MessageSquare, Mail, ThumbsUp, UserCheck, Clock, Undo2, AtSign, Sparkles, Plus, Trash2, ChevronUp, ChevronDown, FileText, Copy, GitBranch, CheckCircle2, XCircle, Flag } from 'lucide-react'
import { get, post } from '../lib/api'
import { Modal, Select, Spinner, cx } from './ui'

export const STEP_TYPES = {
  visit: { label: 'Visit profile', icon: Eye, color: 'bg-sky-50 text-sky-700', text: 'Shows up in their "who viewed your profile".' },
  follow: { label: 'Follow', icon: UserCheck, color: 'bg-sky-50 text-sky-700', text: 'Follow their profile to see their posts.' },
  like: { label: 'Like latest post', icon: ThumbsUp, color: 'bg-sky-50 text-sky-700', text: 'Like their most recent post.' },
  invite: { label: 'Send invitation', icon: UserPlus, color: 'bg-brand-50 text-brand-700', text: 'Connection request with an optional note. Free LinkedIn accounts: 200 characters and only a few notes a month; after that it is sent without a note, so put your greeting in the "If accepted" message too.' },
  message: { label: 'Send message', icon: MessageSquare, color: 'bg-violet-50 text-violet-700', text: 'Only for 1st-degree connections.' },
  inmail: { label: 'Open Profile InMail', icon: Mail, color: 'bg-amber-50 text-amber-700', text: 'Free InMail to Open Profiles, no connection needed.' },
  email: { label: 'Send email', icon: AtSign, color: 'bg-rose-50 text-rose-700', text: 'Uses the mailbox picked for this campaign.' },
  find_email: { label: 'Find email', icon: AtSign, color: 'bg-slate-100 text-slate-700', text: 'Guess the work email from name and company domain.' },
  withdraw: { label: 'Withdraw invitation', icon: Undo2, color: 'bg-slate-100 text-slate-700', text: 'Pull back an invitation that was not accepted.' },
  wait: { label: 'Wait', icon: Clock, color: 'bg-slate-100 text-slate-700', text: 'Pause before the next step.' },
}

const VARS = ['first_name', 'last_name', 'company', 'job_title', 'industry', 'location', 'my_first_name', 'my_company']

let idc = 0
const newId = () => `st${Date.now().toString(36)}${idc++}`

export function newStep(type) {
  const base = { id: newId(), type, delay: { value: type === 'visit' ? 0 : 1, unit: 'days' } }
  if (type === 'invite') return { ...base, note: 'Hi {first_name}, I connect with business owners in {industry}. Would be glad to have you in my network.', accept_wait_days: 14, accepted: [], not_accepted: [] }
  if (type === 'message') return { ...base, body: 'Hi {first_name}, ' }
  if (type === 'inmail') return { ...base, subject: 'A quick idea for {company}', body: 'Hi {first_name}, ' }
  if (type === 'email') return { ...base, subject: 'Quick question, {first_name}', body: 'Hi {first_name},\n\n' }
  return base
}

function TemplatePicker({ type, onPick, onClose }) {
  const [list, setList] = useState(null)
  const map = { invite: 'invitation', message: 'message', inmail: 'inmail', email: 'email' }
  useEffect(() => { get(`/templates?type=${map[type]}`).then(setList) }, [type])
  return (
    <Modal open onClose={onClose} title="Pick a template" size="lg">
      {!list ? <Spinner /> : list.length === 0 ? <p className="text-sm text-slate-500">No templates of this type yet. Add some in Settings → Templates.</p> : (
        <div className="grid gap-2 md:grid-cols-2">
          {list.map((t) => (
            <button key={t.id} onClick={() => { onPick(t); onClose() }} className="rounded-xl border border-slate-200 p-3 text-left hover:border-brand-400 dark:border-ink-800">
              <div className="flex items-center justify-between font-semibold">{t.name}{t.is_library && <span className="badge bg-slate-100 text-slate-500">Library</span>}</div>
              <p className="mt-1 line-clamp-3 text-xs text-slate-500">{t.body}</p>
            </button>
          ))}
        </div>
      )}
    </Modal>
  )
}

function TextWithVars({ value, onChange, max, rows = 4, placeholder }) {
  const id = useState(() => newId())[0]
  const insert = (v) => {
    const el = document.getElementById(id)
    const start = el?.selectionStart ?? value.length
    const next = value.slice(0, start) + `{${v}}` + value.slice(el?.selectionEnd ?? start)
    onChange(next)
    setTimeout(() => { el?.focus(); el?.setSelectionRange(start + v.length + 2, start + v.length + 2) }, 0)
  }
  return (
    <div>
      <textarea id={id} rows={rows} className={cx('input font-[450]', max && value.length > max && 'border-rose-400')} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      <div className="mt-1 flex flex-wrap items-center gap-1">
        {VARS.map((v) => <button key={v} type="button" onClick={() => insert(v)} className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 hover:bg-brand-100 hover:text-brand-800 dark:bg-ink-800 dark:text-slate-300">{`{${v}}`}</button>)}
        {max && <span className={cx('ml-auto text-[11px] tabular-nums', value.length > max ? 'text-rose-600' : 'text-slate-400')}>{value.length}/{max}</span>}
      </div>
      <p className="mt-1 text-[11px] text-slate-400">Tip: use {'{Hi|Hello}'} to rotate wording between people.</p>
    </div>
  )
}

function StepCard({ step, index, onChange, onRemove, onMove, isFirst, isLast, channel, accountId }) {
  const meta = STEP_TYPES[step.type] || STEP_TYPES.wait
  const [picker, setPicker] = useState(false)
  const [preview, setPreview] = useState(null)
  const [previewing, setPreviewing] = useState(false)
  const field = step.type === 'invite' ? 'note' : 'body'
  const hasText = ['invite', 'message', 'inmail', 'email'].includes(step.type)
  const set = (patch) => onChange({ ...step, ...patch })

  const doPreview = async (variant) => {
    setPreviewing(true)
    try {
      const text = variant !== undefined ? step.variants[variant] : step[field]
      const r = await post('/campaigns/preview', { text, ai: !!step.ai, kind: step.type === 'invite' ? 'invite' : step.type, instructions: step.ai_instructions, account_id: accountId })
      setPreview(r)
    } finally { setPreviewing(false) }
  }

  return (
    <div className="card">
      <div className="flex items-center gap-3 rounded-t-2xl border-b border-slate-100 bg-slate-50/60 px-4 py-2.5 dark:border-ink-800 dark:bg-ink-950/30">
        <div className={cx('grid h-8 w-8 place-items-center rounded-lg', meta.color)}><meta.icon className="h-4 w-4" /></div>
        <div className="flex-1">
          <div className="text-sm font-bold">{index + 1}. {meta.label}</div>
          <div className="text-[11px] text-slate-500">{meta.text}</div>
        </div>
        <div className="flex items-center gap-1">
          <button className="btn-ghost btn-sm" disabled={isFirst} onClick={() => onMove(-1)} title="Move up"><ChevronUp className="h-3.5 w-3.5" /></button>
          <button className="btn-ghost btn-sm" disabled={isLast} onClick={() => onMove(1)} title="Move down"><ChevronDown className="h-3.5 w-3.5" /></button>
          <button className="btn-ghost btn-sm text-rose-600" onClick={onRemove} title="Remove step"><Trash2 className="h-3.5 w-3.5" /></button>
        </div>
      </div>
      <div className="space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Clock className="h-4 w-4 text-slate-400" />
          <span className="text-slate-600 dark:text-slate-400">{index === 0 ? 'Start' : 'Wait'}</span>
          <input type="number" min={0} className="input w-20 py-1" value={step.delay?.value ?? 0} onChange={(e) => set({ delay: { ...step.delay, value: Number(e.target.value) } })} />
          <Select className="input w-28 py-1" value={step.delay?.unit || 'days'} onChange={(e) => set({ delay: { ...step.delay, unit: e.target.value } })}><option value="hours">hours</option><option value="days">days</option></Select>
          <span className="text-slate-600 dark:text-slate-400">{index === 0 ? 'after the lead enters the campaign' : 'after the previous step'}</span>
        </div>

        {hasText && (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={!!step.ai} onChange={(e) => set({ ai: e.target.checked })} /><Sparkles className="h-4 w-4 text-violet-500" />Let AI write it for each person</label>
              {!step.ai && <button className="btn-secondary btn-sm" onClick={() => setPicker(true)}><FileText className="h-3.5 w-3.5" />Use a template</button>}
              <button className="btn-ghost btn-sm" onClick={() => doPreview()} disabled={previewing}>{previewing ? <Spinner className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}Preview</button>
            </div>
            {(step.type === 'inmail' || step.type === 'email') && <input className="input" placeholder="Subject" value={step.subject || ''} onChange={(e) => set({ subject: e.target.value })} />}
            {step.ai ? (
              <div>
                <label className="label">Instructions for the AI (optional)</label>
                <textarea className="input" rows={2} placeholder="e.g. Mention their industry and invite them to join Peers Global Unity as a member." value={step.ai_instructions || ''} onChange={(e) => set({ ai_instructions: e.target.value })} />
                <p className="hint">Written fresh for every lead from their profile and your knowledge base.</p>
              </div>
            ) : (
              <>
                <TextWithVars value={step[field] || ''} onChange={(v) => set({ [field]: v })} max={step.type === 'invite' ? 200 : undefined} rows={step.type === 'invite' ? 3 : 4}
                  placeholder={step.type === 'invite' ? 'Leave empty to send without a note' : 'Write your message'} />
                {(step.variants || []).map((v, i) => (
                  <div key={i} className="rounded-xl border border-dashed border-slate-300 p-3 dark:border-ink-800">
                    <div className="mb-1 flex items-center justify-between text-xs font-bold text-slate-500">Variant {String.fromCharCode(66 + i)}<button className="text-rose-600" onClick={() => set({ variants: step.variants.filter((_, j) => j !== i) })}>Remove</button></div>
                    <TextWithVars value={v} onChange={(nv) => set({ variants: step.variants.map((x, j) => (j === i ? nv : x)) })} max={step.type === 'invite' ? 200 : undefined} rows={3} />
                  </div>
                ))}
                {(step.variants || []).length < 2 && <button className="btn-ghost btn-sm" onClick={() => set({ variants: [...(step.variants || []), step[field] || ''] })}><Copy className="h-3.5 w-3.5" />Add A/B variant</button>}
              </>
            )}
            {preview && (
              <div className="rounded-xl bg-brand-50/60 p-3 text-sm dark:bg-ink-950">
                <div className="mb-1 text-xs font-semibold text-brand-800 dark:text-brand-200">Preview for {preview.contact.first_name} {preview.contact.last_name}{preview.contact.company && `, ${preview.contact.company}`}</div>
                <div className="whitespace-pre-wrap">{preview.text || <i className="text-slate-400">(no note)</i>}</div>
              </div>
            )}
          </>
        )}
        {step.type === 'invite' && (
          <div className="flex items-center gap-2 text-sm"><span className="text-slate-600 dark:text-slate-400">If not accepted after</span><input type="number" min={1} className="input w-20 py-1" value={step.accept_wait_days ?? 14} onChange={(e) => set({ accept_wait_days: Number(e.target.value) })} /><span className="text-slate-600 dark:text-slate-400">days, go to the "not accepted" branch</span></div>
        )}
      </div>
      {picker && <TemplatePicker type={step.type} onClose={() => setPicker(false)} onPick={(t) => set({ [field]: t.body, ...(t.subject ? { subject: t.subject } : {}) })} />}

      {step.type === 'invite' && (
        <div className="grid gap-3 rounded-b-2xl border-t border-slate-100 bg-slate-50/50 p-3 md:grid-cols-2 dark:border-ink-800 dark:bg-ink-950/20">
          <Branch kind="accepted" title="If accepted" icon={CheckCircle2} tone="text-emerald-700" steps={step.accepted || []} onChange={(s) => set({ accepted: s })} channel={channel} accountId={accountId} allowed={['message', 'like', 'follow', 'email', 'wait', 'find_email']} />
          <Branch kind="not_accepted" title="If not accepted" icon={XCircle} tone="text-rose-600" steps={step.not_accepted || []} onChange={(s) => set({ not_accepted: s })} channel={channel} accountId={accountId} allowed={['inmail', 'withdraw', 'email', 'visit', 'wait', 'find_email']} />
        </div>
      )}
    </div>
  )
}

// Ready-made steps for the two branches of an invitation.
export function defaultBranch(kind) {
  if (kind === 'accepted') {
    return [
      { ...newStep('message'), delay: { value: 1, unit: 'days' }, body: 'Thanks for connecting, {first_name}! Great to have you in my network. How are things going at your end?' },
      { ...newStep('message'), delay: { value: 4, unit: 'days' }, body: 'Hi {first_name}, hope your week is going well. Happy to help if you ever need anything, and I would love to hear what you are working on.' },
    ]
  }
  return [{ ...newStep('withdraw'), delay: { value: 0, unit: 'days' } }]
}

function Branch({ kind, title, icon: Icon, tone, steps, onChange, channel, allowed, accountId }) {
  return (
    <div>
      <div className={cx('mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide', tone)}><Icon className="h-4 w-4" />{title}
        <button type="button" className="ml-auto rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold normal-case tracking-normal text-brand-700 shadow-sm ring-1 ring-slate-200 hover:bg-brand-50 dark:bg-ink-900 dark:ring-ink-800" onClick={() => onChange(steps.length && !window.confirm('Replace these steps with the default ones?') ? steps : defaultBranch(kind))}>
          {kind === 'accepted' ? 'Use default: thank-you + follow-up' : 'Use default: withdraw'}
        </button>
      </div>
      <StepList steps={steps} onChange={onChange} channel={channel} allowed={allowed} nested accountId={accountId} />
    </div>
  )
}

function AddStep({ onAdd, allowed, channel }) {
  const [open, setOpen] = useState(false)
  const types = allowed.filter((t) => channel !== 'linkedin' || t !== 'email').filter((t) => channel !== 'email' || ['email', 'wait', 'find_email'].includes(t))
  return (
    <div className="relative flex justify-center">
      <button className="btn-secondary btn-sm rounded-full" onClick={() => setOpen(!open)}><Plus className="h-3.5 w-3.5" />Add step</button>
      {open && (
        <div className="card absolute top-9 z-20 grid w-80 grid-cols-2 gap-1 p-2 shadow-xl">
          {types.map((t) => {
            const m = STEP_TYPES[t]
            return <button key={t} className="flex items-center gap-2 rounded-lg px-2 py-2 text-left text-xs font-semibold hover:bg-slate-50 dark:hover:bg-ink-800" onClick={() => { onAdd(newStep(t)); setOpen(false) }}><span className={cx('grid h-6 w-6 place-items-center rounded-md', m.color)}><m.icon className="h-3.5 w-3.5" /></span>{m.label}</button>
          })}
        </div>
      )}
    </div>
  )
}

export function StepList({ steps, onChange, channel = 'linkedin', allowed, nested, accountId }) {
  const all = allowed || ['visit', 'follow', 'like', 'invite', 'message', 'inmail', 'email', 'find_email', 'withdraw', 'wait']
  const hasInvite = steps.some((s) => s.type === 'invite')
  const update = (i, s) => onChange(steps.map((x, j) => (j === i ? s : x)))
  const move = (i, d) => { const n = [...steps]; [n[i], n[i + d]] = [n[i + d], n[i]]; onChange(n) }
  return (
    <div className="space-y-2">
      {steps.length === 0 && <div className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500 dark:border-ink-800">{nested ? 'No steps: the sequence ends here.' : 'No steps yet.'}</div>}
      {steps.map((s, i) => (
        <div key={s.id || i}>
          <StepCard step={s} index={i} channel={channel} accountId={accountId} isFirst={i === 0} isLast={i === steps.length - 1}
            onChange={(ns) => update(i, ns)} onRemove={() => onChange(steps.filter((_, j) => j !== i))} onMove={(d) => move(i, d)} />
          {s.type === 'invite' && (s.accepted?.length || s.not_accepted?.length) && i < steps.length - 1 ? (
            <p className="mt-1 text-center text-[11px] text-amber-600"><GitBranch className="mr-1 inline h-3 w-3" />Steps below run only for leads whose branches are empty.</p>
          ) : null}
          {i < steps.length - 1 && <div className="mx-auto h-3 w-px bg-slate-300 dark:bg-ink-800" />}
        </div>
      ))}
      <AddStep onAdd={(s) => onChange([...steps, s])} allowed={hasInvite ? all.filter((t) => t !== 'invite') : all} channel={channel} />
      {!nested && steps.length > 0 && <div className="flex justify-center"><span className="badge bg-slate-100 text-slate-500"><Flag className="h-3 w-3" />Campaign complete (anyone who replies leaves the sequence)</span></div>}
    </div>
  )
}
