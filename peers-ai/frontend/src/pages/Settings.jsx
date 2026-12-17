import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Settings as SettingsIcon, Cpu, PhoneCall, KeyRound, Webhook, Gauge, ShieldCheck, Building2, Plus, Trash2, Copy, PlugZap } from 'lucide-react'
import { del, get, post, put, timeAgo } from '../lib/api'
import { Badge, Field, Loading, Modal, PageHeader, Spinner, Toggle, cx, useAction, useLoad, useToast } from '../components/ui'

const TABS = [
  ['general', Building2, 'General'], ['models', Cpu, 'AI models'], ['calling', PhoneCall, 'Calling'], ['keys', KeyRound, 'API keys'],
  ['webhooks', Webhook, 'Webhooks'], ['limits', Gauge, 'Usage and limits'], ['compliance', ShieldCheck, 'Compliance'],
]
const PRESETS = [
  ['Groq (fast, free tier)', 'https://api.groq.com/openai/v1'], ['Google Gemini', 'https://generativelanguage.googleapis.com/v1beta/openai'],
  ['OpenAI', 'https://api.openai.com/v1'], ['OpenRouter', 'https://openrouter.ai/api/v1'], ['Sarvam (Indian languages)', 'https://api.sarvam.ai/v1'],
]

export default function Settings() {
  const { '*': sub } = useParams()
  const tab = sub || 'general'
  const nav = useNavigate()
  const { data, loading, setData } = useLoad(() => get('/settings'), [])
  if (loading || !data) return <Loading />
  return (
    <div>
      <PageHeader icon={SettingsIcon} title="Settings" subtitle="Peers AI settings for this workspace. Your sign-in and team are managed in Peers Leads." />
      <div className="flex gap-5">
        <div className="w-52 shrink-0 space-y-0.5">{TABS.map(([v, I, l]) => <button key={v} onClick={() => nav(`/settings/${v}`)} className={cx('flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium', tab === v ? 'bg-brand-50 text-brand-800 dark:bg-ink-800 dark:text-brand-200' : 'hover:bg-slate-100 dark:hover:bg-ink-800')}><I className="h-4 w-4" />{l}</button>)}</div>
        <div className="min-w-0 flex-1">
          {tab === 'general' && <General s={data} onSaved={setData} />}
          {tab === 'models' && <Models s={data} onSaved={setData} />}
          {tab === 'calling' && <Calling s={data} onSaved={setData} />}
          {tab === 'keys' && <Keys s={data} onSaved={setData} />}
          {tab === 'webhooks' && <Simple k="webhook" title="Webhooks" hint="Default address for call events. An agent's own webhook wins." s={data} onSaved={setData} fields={[['url', 'URL', 'https://your-server.com/peers-ai'], ['timeout', 'Timeout (s)', '5', 'number']]} />}
          {tab === 'limits' && <Limits s={data} onSaved={setData} />}
          {tab === 'compliance' && <Compliance s={data} onSaved={setData} />}
        </div>
      </div>
    </div>
  )
}

function Card({ title, hint, children, footer }) {
  return <div className="card mb-4"><div className="border-b border-slate-100 px-5 py-3 dark:border-ink-800"><div className="font-semibold">{title}</div>{hint && <p className="text-xs text-slate-500">{hint}</p>}</div><div className="space-y-3 p-5">{children}</div>{footer && <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3 dark:border-ink-800">{footer}</div>}</div>
}

function General({ s, onSaved }) {
  const [name, setName] = useState(s.company || '')
  const [run, busy] = useAction()
  return (
    <Card title="Company" hint="Used as {{company}} in agent instructions." footer={<button className="btn-primary" disabled={busy} onClick={() => run(() => put('/settings', { company: name }), 'Saved').then(onSaved)}>Save</button>}>
      <Field label="Company name"><input className="input max-w-md" value={name} onChange={(e) => setName(e.target.value)} /></Field>
    </Card>
  )
}

function Models({ s, onSaved }) {
  const [edit, setEdit] = useState(null)
  const [testing, setTesting] = useState(null)
  const [run, busy] = useAction()
  const toast = useToast()
  const { data: catalog, reload } = useLoad(() => get('/catalog'), [])
  const test = async (p) => {
    const model = catalog?.providers.find((x) => x.id === p.id)?.models?.[0] || p.models?.[0]
    if (!model) return toast('No models found for this provider yet. Check the key and address.', 'error')
    setTesting(p.id)
    try { const r = await post('/settings/providers/test', { provider: p.id, model }); toast(r.ok ? `${p.name} answered in ${(r.ms / 1000).toFixed(1)}s with ${model}` : `Failed: ${r.error || 'no answer'}`, r.ok ? 'success' : 'error') } finally { setTesting(null) }
  }
  return (
    <>
      <Card title="AI models" hint="Your own AI on this computer (Ollama) is free and always available. Add a cloud provider for faster or stronger models; you pay that provider directly.">
        {s.providers.map((p) => (
          <div key={p.id} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 dark:border-ink-800">
            <Cpu className="h-5 w-5 text-brand-700" />
            <div className="min-w-0 flex-1"><div className="font-semibold">{p.name} {p.id === 'ollama' && <Badge color="green">Free, on this PC</Badge>}</div><div className="truncate text-xs text-slate-500">{p.base_url} · {(catalog?.providers.find((x) => x.id === p.id)?.models || []).join(', ') || 'no models found'}</div></div>
            <button className="btn-secondary btn-sm" disabled={testing === p.id} onClick={() => test(p)}>{testing === p.id ? <Spinner className="h-3.5 w-3.5" /> : <PlugZap className="h-3.5 w-3.5" />}Test</button>
            {p.id !== 'ollama' && <><button className="btn-ghost btn-sm" onClick={() => setEdit({ ...p, api_key: '' })}>Edit</button><button className="btn-ghost btn-sm" title="Remove" onClick={() => run(() => del(`/settings/providers/${p.id}`), 'Removed').then((r) => { onSaved(r); reload() })}><Trash2 className="h-3.5 w-3.5" /></button></>}
          </div>
        ))}
        <button className="btn-secondary" onClick={() => setEdit({ name: '', base_url: '', api_key: '', models: [] })}><Plus className="h-4 w-4" />Add a provider</button>
      </Card>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit provider' : 'Add a provider'} subtitle="Any service that works like the OpenAI API."
        footer={<><button className="btn-secondary" onClick={() => setEdit(null)}>Cancel</button><button className="btn-primary" disabled={busy || !edit?.name || !edit?.base_url} onClick={() => run(() => post('/settings/providers', { ...edit, id: edit.id || null })).then((r) => { toast(r.ok ? `Connected: ${r.models.length} models found` : 'Saved, but no models were listed. Check the key, or type model names.', r.ok ? 'success' : 'error'); setEdit(null); get('/settings').then(onSaved); reload() })}>{busy && <Spinner />}Save</button></>}>
        {edit && <div className="space-y-3">
          {!edit.id && <div className="flex flex-wrap gap-1.5">{PRESETS.map(([n, u]) => <button key={n} className="rounded-full border border-slate-200 px-2.5 py-1 text-xs hover:bg-slate-50 dark:border-ink-800 dark:hover:bg-ink-800" onClick={() => setEdit({ ...edit, name: n.split(' (')[0], base_url: u })}>{n}</button>)}</div>}
          <Field label="Name"><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
          <Field label="Address (base URL)"><input className="input" value={edit.base_url} onChange={(e) => setEdit({ ...edit, base_url: e.target.value })} /></Field>
          <Field label="API key" hint={edit.has_key ? 'Leave empty to keep the saved key.' : 'Stored encrypted.'}><input className="input" type="password" autoComplete="off" value={edit.api_key} onChange={(e) => setEdit({ ...edit, api_key: e.target.value })} /></Field>
          <Field label="Model names (optional, comma separated)" hint="Only needed if the provider does not list its models."><input className="input" defaultValue={(edit.models || []).join(', ')} onBlur={(e) => setEdit({ ...edit, models: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} /></Field>
        </div>}
      </Modal>
    </>
  )
}

function Calling({ s, onSaved }) {
  const [v, setV] = useState({ public_url: s.voice.public_url || '', stt: s.voice.stt || { provider: 'deepgram' }, tts: s.voice.tts || { provider: 'deepgram' }, stt_key: '', tts_key: '', sarvam_key: '' })
  const [run, busy] = useAction()
  return (
    <>
      <Card title="Voice service for real phone calls" hint="Phone calls need speech-to-text, text-to-speech and a public address the calling provider can reach. Browser test calls work without any of this."
        footer={<button className="btn-primary" disabled={busy} onClick={() => run(() => put('/settings', { voice: v }), 'Saved').then(onSaved)}>Save</button>}>
        <Field label="Public address of the voice service" hint="For example https://voice.yourdomain.com once it runs on your server."><input className="input max-w-lg" value={v.public_url} onChange={(e) => setV({ ...v, public_url: e.target.value })} placeholder="https://…" /></Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Speech to text"><select className="input" value={v.stt.provider} onChange={(e) => setV({ ...v, stt: { provider: e.target.value } })}><option value="local">Free, on this PC (Whisper)</option><option value="deepgram">Deepgram ($200 free credit)</option><option value="sarvam">Sarvam (Indian languages)</option><option value="google">Google Speech</option></select></Field>
          <Field label="Its API key" hint={s.voice.has_stt_key ? 'Saved. Leave empty to keep it.' : 'Stored encrypted.'}><input className="input" type="password" autoComplete="off" value={v.stt_key} onChange={(e) => setV({ ...v, stt_key: e.target.value })} /></Field>
          <Field label="Text to speech"><select className="input" value={v.tts.provider} onChange={(e) => setV({ ...v, tts: { provider: e.target.value } })}><option value="local">Free, on this PC (IndicF5 + Kokoro)</option><option value="deepgram">Deepgram Aura</option><option value="elevenlabs">ElevenLabs</option><option value="cartesia">Cartesia</option><option value="sarvam">Sarvam (Indian languages)</option><option value="openai">OpenAI</option></select></Field>
          <Field label="Its API key" hint={s.voice.has_tts_key ? 'Saved. Leave empty to keep it.' : 'Stored encrypted.'}><input className="input" type="password" autoComplete="off" value={v.tts_key} onChange={(e) => setV({ ...v, tts_key: e.target.value })} /></Field>
          <Field label="Hindi, Gujarati and other Indian voices (Sarvam key)" hint={s.voice.has_sarvam_key ? 'Saved. Leave empty to keep it.' : 'Needed for replies in Indian languages. Free key with ₹100 credit: indus.sarvam.ai'}><input className="input" type="password" autoComplete="off" value={v.sarvam_key} onChange={(e) => setV({ ...v, sarvam_key: e.target.value })} /></Field>
        </div>
      </Card>
      <Card title="Where to get numbers" hint="Buy the number from one of these, then connect it on the Phone numbers page.">
        <ul className="ml-4 list-disc text-sm text-slate-600 dark:text-slate-300">
          <li><b>Exotel</b>: Indian numbers, about ₹0.30 to ₹1 a minute. Needs company KYC.</li>
          <li><b>Plivo</b>: Indian and global numbers, about ₹0.60 a minute in India.</li>
          <li><b>Twilio</b>: quickest to try, costs more for India.</li>
          <li><b>Any SIP trunk</b>: if your company already has a phone line provider.</li>
        </ul>
      </Card>
    </>
  )
}

function Keys({ s, onSaved }) {
  const [name, setName] = useState('')
  const [kind, setKind] = useState('secret')
  const [shown, setShown] = useState(null)
  const [run, busy] = useAction()
  const toast = useToast()
  const reload = () => get('/settings').then(onSaved)
  return (
    <Card title="API keys" hint="Let your own systems start calls and read results.">
      <div className="flex gap-2"><input className="input max-w-xs" placeholder="Key name, e.g. CRM" value={name} onChange={(e) => setName(e.target.value)} /><select className="input w-36" value={kind} onChange={(e) => setKind(e.target.value)}><option value="secret">Secret key</option><option value="public">Public key</option></select><button className="btn-primary" disabled={busy || !name.trim()} onClick={() => run(() => post('/settings/keys', { name, kind })).then((r) => { setShown(r.plain); setName(''); reload() })}><Plus className="h-4 w-4" />Create</button></div>
      {shown && <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Copy this key now, it is shown only once:<div className="mt-1 flex items-center gap-2 font-mono text-xs">{shown}<button title="Copy" onClick={() => { navigator.clipboard.writeText(shown); toast('Copied') }}><Copy className="h-3.5 w-3.5" /></button></div></div>}
      {s.keys.map((k) => <div key={k.id} className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-ink-800"><KeyRound className="h-4 w-4 text-slate-400" /><span className="flex-1 font-medium">{k.name}</span><Badge>{k.kind}</Badge><span className="font-mono text-xs text-slate-500">…{k.last4}</span><span className="text-xs text-slate-400">{timeAgo(k.created_at)}</span><button className="btn-ghost btn-sm" title="Delete" onClick={() => run(() => del(`/settings/keys/${k.id}`), 'Deleted').then(reload)}><Trash2 className="h-3.5 w-3.5" /></button></div>)}
    </Card>
  )
}

function Simple({ k, title, hint, s, onSaved, fields }) {
  const [v, setV] = useState(s[k] || {})
  const [run, busy] = useAction()
  return (
    <Card title={title} hint={hint} footer={<button className="btn-primary" disabled={busy} onClick={() => run(() => put('/settings', { [k]: v }), 'Saved').then(onSaved)}>Save</button>}>
      {fields.map(([f, l, ph, type]) => <Field key={f} label={l}><input className="input max-w-lg" type={type || 'text'} value={v[f] ?? ''} placeholder={ph} onChange={(e) => setV({ ...v, [f]: type === 'number' ? Number(e.target.value) : e.target.value })} /></Field>)}
    </Card>
  )
}

function Limits({ s, onSaved }) {
  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-3"><div className="card p-4"><div className="text-2xl font-bold">{s.usage.minutes_this_month}</div><div className="text-xs text-slate-500">Call minutes this month</div></div><div className="card p-4"><div className="text-2xl font-bold">{s.usage.calls_this_month}</div><div className="text-xs text-slate-500">Calls and chats this month</div></div></div>
      <Simple k="limits" title="Limits" hint="Keep costs and load under control." s={s} onSaved={onSaved} fields={[['concurrency', 'Phone calls at the same time', '5', 'number'], ['max_tokens', 'Longest AI context (tokens)', '8192', 'number']]} />
    </>
  )
}

function Compliance({ s, onSaved }) {
  const [v, setV] = useState(s.compliance || { national_dnc: false, calling_hours: { start: '09:00', end: '21:00' } })
  const [run, busy] = useAction()
  return (
    <Card title="Compliance" hint="Rules every outbound call follows." footer={<button className="btn-primary" disabled={busy} onClick={() => run(() => put('/settings', { compliance: v }), 'Saved').then(onSaved)}>Save</button>}>
      <Toggle checked={!!v.national_dnc} onChange={(x) => setV({ ...v, national_dnc: x })} label="Respect the national do-not-call list" description="In India, promotional calls must skip numbers on the TRAI NCPR (DND) list. Upload it on Contacts as do-not-call, or check it with your provider." />
      <div className="grid max-w-md grid-cols-2 gap-3">
        <Field label="No calls before"><input type="time" className="input" value={v.calling_hours?.start || '09:00'} onChange={(e) => setV({ ...v, calling_hours: { ...v.calling_hours, start: e.target.value } })} /></Field>
        <Field label="No calls after"><input type="time" className="input" value={v.calling_hours?.end || '21:00'} onChange={(e) => setV({ ...v, calling_hours: { ...v.calling_hours, end: e.target.value } })} /></Field>
      </div>
    </Card>
  )
}
