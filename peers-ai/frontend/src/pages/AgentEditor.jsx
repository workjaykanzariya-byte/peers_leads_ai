import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft, Check, ChevronDown, Copy, Cpu, History as HistoryIcon, Mic2, Plus, Rocket, Sparkles, Trash2, Wrench, BookOpen, BookMarked, AudioLines, FileAudio, PhoneCall, Shield, ClipboardList, Brain, Webhook, Clock, Volume2, Network, Play, Square,
} from 'lucide-react'
import { get, post, put, timeAgo } from '../lib/api'
import { Badge, Field, Loading, Menu, MenuItem, Segmented, Toggle, cx, useAction, useLoad, useToast } from '../components/ui'
import TestPanel from '../components/TestPanel'
import WorkflowMap from '../components/WorkflowMap'
import { FieldModal, FlowEditor, FunctionModal, ImproveModal } from '../components/AgentParts'

export const LANGUAGES = [
  ['en-IN', 'English (India)'], ['en-US', 'English (US)'], ['en-GB', 'English (UK)'], ['hi-IN', 'Hindi'], ['gu-IN', 'Gujarati'], ['mr-IN', 'Marathi'], ['ta-IN', 'Tamil'], ['te-IN', 'Telugu'],
  ['kn-IN', 'Kannada'], ['bn-IN', 'Bengali'], ['ml-IN', 'Malayalam'], ['pa-IN', 'Punjabi'], ['es-ES', 'Spanish'], ['fr-FR', 'French'], ['de-DE', 'German'], ['ar-AE', 'Arabic'], ['multi', 'Multilingual (follows the caller)'],
]
// Indian voices for agents that run on Modal (see modal/voices.py). Each one speaks English, Hindi and Gujarati.
const MODAL_VOICES = [['kavya', 'Kavya', 'Natural', 'Women'], ['maitri', 'Maitri', 'Natural', 'Women'], ['vinaya', 'Vinaya', 'Natural', 'Women'], ['priya', 'Priya', 'Soft', 'Women'], ['asha', 'Asha', 'Clear', 'Women'], ['nisha', 'Nisha', 'Bright', 'Women'], ['arjun', 'Arjun', 'Clear', 'Men'], ['rohan', 'Rohan', 'Warm', 'Men'], ['kabir', 'Kabir', 'Deep', 'Men']]
const PHONE_VOICES = [['elevenlabs', 'ElevenLabs'], ['cartesia', 'Cartesia'], ['deepgram', 'Deepgram Aura'], ['sarvam', 'Sarvam (Indian languages)'], ['openai', 'OpenAI']]

function Section({ icon: Icon, title, hint, children, open: start = false, badge }) {
  const [open, setOpen] = useState(start)
  return (
    <div className="border-b border-slate-100 last:border-0 dark:border-ink-800">
      <button className="flex w-full items-center gap-2.5 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-ink-800/50" onClick={() => setOpen(!open)}>
        <Icon className="h-4 w-4 text-slate-500" /><span className="flex-1 text-sm font-semibold">{title}</span>
        {badge !== undefined && badge !== null && <Badge>{badge}</Badge>}
        <ChevronDown className={cx('h-4 w-4 text-slate-400 transition', open && 'rotate-180')} />
      </button>
      {open && <div className="space-y-3 px-4 pb-4">{hint && <p className="text-xs text-slate-500">{hint}</p>}{children}</div>}
    </div>
  )
}

export function Slider({ label, value, min, max, step, onChange, fmt = (v) => v, hint }) {
  return (
    <div>
      <div className="flex justify-between text-xs"><span className="font-semibold text-slate-600 dark:text-slate-400">{label}</span><span className="tabular-nums text-slate-500">{fmt(value)}</span></div>
      <input type="range" className="w-full accent-brand-600" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      {hint && <p className="hint">{hint}</p>}
    </div>
  )
}

/** The six phone voices as cards. The play button plays a short sample of that voice, as it sounds on a call. */
function VoicePicker({ value, onChange }) {
  const [playing, setPlaying] = useState(null)
  const audio = useRef(null)
  const toast = useToast()
  const stop = () => { audio.current?.pause(); audio.current = null; setPlaying(null) }
  useEffect(() => () => audio.current?.pause(), [])
  const play = (id) => {
    const same = playing === id
    stop()
    if (same) return
    const x = new Audio(`/voices/${id}.wav`)
    x.onended = stop
    audio.current = x
    setPlaying(id)
    x.play().catch((e) => { if (audio.current === x) { stop(); if (e.name !== 'AbortError') toast('This sample could not be played.', 'error') } })
  }
  const now = MODAL_VOICES.some((v) => v[0] === value) ? value : 'priya'
  return (
    <div role="radiogroup" aria-label="Voice for phone calls">
      <div className="label">Voice for phone calls</div>
      <div className="grid grid-cols-2 gap-2">
        {['Women', 'Men'].map((group) => (
          <div key={group} className="space-y-1.5">
            <div className="text-[11px] font-medium text-slate-500">{group}</div>
            {MODAL_VOICES.filter((v) => v[3] === group).map(([id, name, sound]) => (
              <div key={id} className={cx('flex items-center rounded-xl border transition', id === now ? 'border-brand-600 bg-brand-50 dark:bg-brand-900/30' : 'border-slate-200 hover:border-slate-300 dark:border-ink-800 dark:hover:border-ink-700')}>
                <button type="button" role="radio" aria-checked={id === now} className="flex min-w-0 flex-1 items-center gap-2 py-2 pl-3 text-left" onClick={() => onChange(id)}>
                  <span className="min-w-0 flex-1"><span className="block text-sm font-semibold leading-tight">{name}</span><span className="block text-xs text-slate-500">{sound}</span></span>
                  {id === now && <Check className="h-4 w-4 shrink-0 text-brand-700 dark:text-brand-300" />}
                </button>
                <button type="button" className="m-1 grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-brand-700 dark:hover:bg-ink-800" aria-label={playing === id ? `Stop ${name}` : `Play ${name}`} title={playing === id ? 'Stop' : 'Play a sample'} onClick={() => play(id)}>
                  {playing === id ? <Square className="h-3.5 w-3.5 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current" />}
                </button>
              </div>
            ))}
          </div>
        ))}
      </div>
      <p className="hint">Indian accent in English, Hindi and Gujarati. Your choice is used from the next call.</p>
    </div>
  )
}

const pick = 'btn-secondary btn-sm h-9 w-full rounded-xl px-3'
const lines = (obj) => Object.entries(obj || {}).map(([k, v]) => `${k} = ${v}`).join('\n')
const unlines = (t) => Object.fromEntries(t.split('\n').filter((l) => l.includes('=')).map((l) => { const [k, ...v] = l.split('='); return [k.trim(), v.join('=').trim()] }))

export default function AgentEditor() {
  const { id } = useParams()
  const nav = useNavigate()
  const toast = useToast()
  const { data: catalog } = useLoad(() => get('/catalog'), [])
  const { data: kbs } = useLoad(() => get('/knowledge-bases'), [])
  const { data: agentsData } = useLoad(() => get('/agents'), [])
  const [a, setA] = useState(null)
  const [saved, setSaved] = useState('saved')
  const [run, busy] = useAction()
  const [improve, setImprove] = useState(false)
  const [map, setMap] = useState(false)
  const [fnModal, setFnModal] = useState(null)
  const [fieldModal, setFieldModal] = useState(null)
  const [lastCall, setLastCall] = useState(null)
  const [voices, setVoices] = useState([])
  const timer = useRef(null)
  const pending = useRef({})

  useEffect(() => { get(`/agents/${id}`).then(setA).catch((e) => { toast(e.message, 'error'); nav('/agents') }) }, [id])
  useEffect(() => {
    const load = () => setVoices(window.speechSynthesis?.getVoices() || [])
    load()
    window.speechSynthesis?.addEventListener?.('voiceschanged', load)
    return () => window.speechSynthesis?.removeEventListener?.('voiceschanged', load)
  }, [])

  const flush = async () => {
    clearTimeout(timer.current)
    const body = pending.current
    pending.current = {}
    if (!Object.keys(body).length) return
    setSaved('saving')
    try { await put(`/agents/${id}`, body); setSaved('saved') } catch (e) { setSaved('error'); toast(e.message, 'error') }
  }
  useEffect(() => () => { flush() }, [])
  const change = (patch) => {
    setA((x) => ({ ...x, ...patch }))
    pending.current = { ...pending.current, ...patch }
    setSaved('pending')
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, 700)
  }
  const setS = (sec, key, val) => change({ settings: { ...a.settings, [sec]: { ...(a.settings?.[sec] || {}), [key]: val } } })
  const S = (sec, key, dflt) => a.settings?.[sec]?.[key] ?? dflt
  const toggleIn = (sec, key, item, on) => setS(sec, key, on ? [...(S(sec, key, []) || []), item] : (S(sec, key, []) || []).filter((x) => x !== item))

  if (!a || !catalog) return <Loading />
  const provider = catalog.providers.find((p) => p.id === (a.llm?.provider || 'ollama')) || catalog.providers[0]
  const onModal = a.settings?.speech_provider === 'modal'
  const handbookOn = a.handbook || []
  const customCount = (a.post_call || []).filter((f) => !f.builtin).length
  const hear = () => {
    const u = new SpeechSynthesisUtterance((a.welcome_message || 'Hello, how can I help you today?').replace(/\{\{.*?\}\}/g, ''))
    const v = voices.find((x) => x.name === a.voice?.name)
    if (v) u.voice = v
    u.lang = v?.lang || a.language
    u.rate = a.voice?.rate || 1
    u.pitch = a.voice?.pitch || 1
    speechSynthesis.cancel(); speechSynthesis.speak(u)
  }
  const publish = () => run(async () => { await flush(); const r = await post(`/agents/${id}/publish`); setA(r); return r }, (r) => `Published version ${r.version}`)
  const restore = (v) => run(async () => { const r = await post(`/agents/${id}/restore/${v}`); setA(r) }, `Version ${v} restored`)

  return (
    <div className="-mx-6 -my-6 flex h-[calc(100vh-3.5rem)] flex-col">
      <div className="flex items-center gap-3 border-b border-slate-200 bg-white px-5 py-2.5 dark:border-ink-800 dark:bg-ink-900">
        <Link to="/agents" className="btn-ghost btn-sm" title="Back to agents"><ArrowLeft className="h-4 w-4" /></Link>
        <input className="min-w-0 flex-1 rounded-lg bg-transparent px-2 py-1 text-lg font-bold outline-none hover:bg-slate-50 focus:bg-slate-50 dark:hover:bg-ink-800 dark:focus:bg-ink-800" value={a.name} onChange={(e) => change({ name: e.target.value })} />
        <span className="hidden items-center gap-1 text-xs text-slate-400 lg:flex">Agent ID {a.id}<button title="Copy" onClick={() => { navigator.clipboard.writeText(String(a.id)); toast('Copied') }}><Copy className="h-3 w-3" /></button></span>
        <span className="text-xs text-slate-500">{saved === 'saving' || saved === 'pending' ? 'Saving…' : saved === 'error' ? <span className="text-rose-600">Not saved</span> : <span className="flex items-center gap-1"><Check className="h-3.5 w-3.5 text-emerald-600" />Saved</span>}</span>
        <Menu trigger={<button className="btn-secondary btn-sm"><HistoryIcon className="h-3.5 w-3.5" />{a.published_at ? `v${a.version}` : 'Draft'}<ChevronDown className="h-3.5 w-3.5" /></button>}>
          <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">Published versions</div>
          {!(a.versions || []).length && <div className="px-3 py-2 text-xs text-slate-500">Nothing published yet</div>}
          {[...(a.versions || [])].reverse().map((v) => <MenuItem key={v.id} icon={HistoryIcon} onClick={() => restore(v.version)}>Restore v{v.version}<span className="ml-auto text-xs text-slate-400">{timeAgo(v.created_at)}</span></MenuItem>)}
        </Menu>
        <button className="btn-secondary btn-sm" onClick={() => setMap(true)}><Network className="h-3.5 w-3.5" />Workflow</button>
        <button className="btn-primary btn-sm" disabled={busy} onClick={publish}><Rocket className="h-3.5 w-3.5" />Publish</button>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1 overflow-y-auto p-5 scroll-thin">
          <div className="mb-4 grid grid-cols-2 gap-2 min-[1700px]:grid-cols-4">
            <Menu align="left" trigger={<button className={pick}><Cpu className="h-3.5 w-3.5 shrink-0" /><span className="min-w-0 flex-1 truncate text-left">{a.llm?.model || 'llama3.2'}</span><ChevronDown className="h-3.5 w-3.5 shrink-0" /></button>}>
              <div className="w-80 p-2" onClick={(e) => e.stopPropagation()}>
                <Field label="AI provider"><select className="input" value={a.llm?.provider || 'ollama'} onChange={(e) => { const p = catalog.providers.find((x) => x.id === e.target.value); change({ llm: { ...a.llm, provider: e.target.value, model: p?.models?.[0] || '' } }) }}>
                  {catalog.providers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
                <Field label="Model" className="mt-2"><select className="input" value={a.llm?.model || ''} onChange={(e) => change({ llm: { ...a.llm, model: e.target.value } })}>
                  {(provider?.models || []).map((m) => <option key={m}>{m}</option>)}{a.llm?.model && !(provider?.models || []).includes(a.llm.model) && <option>{a.llm.model}</option>}</select></Field>
                <div className="mt-3"><Slider label="Creativity (temperature)" min={0} max={1} step={0.05} value={a.llm?.temperature ?? 0.2} onChange={(v) => change({ llm: { ...a.llm, temperature: v } })} hint="Low keeps answers steady and on script." /></div>
                <p className="hint mt-2">Add Groq, Gemini, OpenAI or any compatible service in Settings, AI models.</p>
              </div>
            </Menu>
            <Menu align="left" trigger={<button className={pick}><Mic2 className="h-3.5 w-3.5 shrink-0" /><span className="min-w-0 flex-1 truncate text-left">{a.voice?.persona || 'Voice'} · {!a.voice?.provider || a.voice.provider === 'browser' ? 'Browser voice' : a.voice.provider === 'modal' ? (MODAL_VOICES.find((v) => v[0] === a.voice.voice_id)?.[1] || 'Modal') : PHONE_VOICES.find((v) => v[0] === a.voice.provider)?.[1]}</span><ChevronDown className="h-3.5 w-3.5 shrink-0" /></button>}>
              <div className="w-[26rem] max-w-full space-y-4 p-3" onClick={(e) => e.stopPropagation()}>
                <Field label="Agent's name"><input className="input" value={a.voice?.persona || ''} onChange={(e) => change({ voice: { ...a.voice, persona: e.target.value } })} /></Field>
                {onModal ? <VoicePicker value={a.voice?.voice_id} onChange={(voice_id) => change({ voice: { ...a.voice, provider: 'modal', voice_id } })} /> : <Field label="Voice for phone calls" hint="Used on real phone calls. Needs that provider's key in Settings, Calling.">
                  <div className="flex gap-2">
                    <select className="input" value={a.voice?.provider || 'browser'} onChange={(e) => change({ voice: { ...a.voice, provider: e.target.value } })}><option value="browser">Not set yet</option>{PHONE_VOICES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                    <input className="input" placeholder="Voice ID" value={a.voice?.voice_id || ''} onChange={(e) => change({ voice: { ...a.voice, voice_id: e.target.value } })} />
                  </div>
                </Field>}
                <div className="space-y-3 border-t border-slate-100 pt-3 dark:border-ink-800">
                  <div>
                    <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">Browser test voice</div>
                    <p className="text-xs text-slate-500">Only for “Test your agent” on this page. Phone calls do not use it.</p>
                  </div>
                  <select className="input" aria-label="Browser test voice" value={a.voice?.name || ''} onChange={(e) => change({ voice: { ...a.voice, name: e.target.value } })}>
                    <option value="">Best match for the language</option>
                    {voices.map((v) => <option key={v.name} value={v.name}>{v.name} ({v.lang})</option>)}
                  </select>
                  <div className="grid grid-cols-2 gap-4">
                    <Slider label="Speed" min={0.6} max={1.6} step={0.05} value={a.voice?.rate ?? 1} onChange={(v) => change({ voice: { ...a.voice, rate: v } })} fmt={(v) => `${v}x`} />
                    <Slider label="Pitch" min={0.5} max={1.5} step={0.05} value={a.voice?.pitch ?? 1} onChange={(v) => change({ voice: { ...a.voice, pitch: v } })} />
                  </div>
                  <button className="btn-secondary btn-sm w-full" onClick={hear}><Volume2 className="h-3.5 w-3.5" />Hear browser voice</button>
                </div>
              </div>
            </Menu>
            <select aria-label="Language" className="input h-9 py-1 text-xs font-semibold" value={a.language || 'en-IN'} onChange={(e) => change({ language: e.target.value })}>{LANGUAGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            <select aria-label="Agent type" className="input h-9 py-1 text-xs font-semibold" value={a.engine} onChange={(e) => change({ engine: e.target.value, flow: a.flow || { nodes: [] } })}><option value="single_prompt">Single prompt</option><option value="flow">Conversation flow</option></select>
          </div>

          <div className="card mb-4">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5 dark:border-ink-800">
              <div className="text-sm font-semibold">{a.engine === 'flow' ? 'Global instructions' : 'Instructions'}</div>
              <button className="btn-ghost btn-sm text-brand-700" onClick={() => setImprove(true)}><Sparkles className="h-3.5 w-3.5" />Edit with AI</button>
            </div>
            <textarea className="block h-[65vh] min-h-[42vh] w-full resize-y bg-transparent p-4 font-mono text-[13px] leading-relaxed outline-none" value={a.prompt || ''} onChange={(e) => change({ prompt: e.target.value })}
              placeholder={'## Role\nWho the agent is and what it should do.\n\nUse {{first_name}} style variables for details you pass in.'} />
            <div className="border-t border-slate-100 px-4 py-2 text-[11px] text-slate-400 dark:border-ink-800">Variables: {'{{first_name}} {{last_name}} {{phone}} {{company}} {{current_time}}'} and anything you pass into the call.<span className="float-right tabular-nums">{(a.prompt || '').length.toLocaleString()} letters</span></div>
          </div>

          {a.engine === 'flow' && <FlowEditor flow={a.flow || { nodes: [] }} onChange={(flow) => change({ flow })} />}

          <div className="card p-4">
            <div className="mb-2 text-sm font-semibold">Welcome message</div>
            <Segmented value={a.welcome_mode} onChange={(v) => change({ welcome_mode: v })} options={[{ value: 'ai_first', label: 'Agent says this first' }, { value: 'ai_dynamic', label: 'Agent opens in its own words' }, { value: 'user_first', label: 'Wait for the caller' }]} />
            {a.welcome_mode === 'ai_first' && <textarea className="input mt-3" rows={2} value={a.welcome_message || ''} onChange={(e) => change({ welcome_message: e.target.value })} placeholder="Hi, this is Maya from {{company}}. How can I help?" />}
            {a.language === 'multi' && <StartLanguage a={a} change={change} />}
            <div className="mt-3 max-w-xs"><Slider label="Pause before speaking" min={0} max={5000} step={100} value={a.pause_ms || 0} onChange={(v) => change({ pause_ms: v })} fmt={(v) => `${(v / 1000).toFixed(1)}s`} /></div>
          </div>
        </div>

        <div className="w-[320px] shrink-0 min-[1700px]:w-[380px] overflow-y-auto border-l border-slate-200 bg-white scroll-thin dark:border-ink-800 dark:bg-ink-900">
          <Section icon={Wrench} title="Functions" badge={(a.functions || []).length} open hint="Actions the agent can take during a conversation.">
            {(a.functions || []).map((f, i) => (
              <div key={i} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 dark:border-ink-800">
                <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{f.name || f.type}</div><div className="truncate text-xs text-slate-500">{catalog.functions.find((x) => x.type === f.type)?.title}{f.description ? ` · ${f.description}` : ''}</div></div>
                <button className="btn-ghost btn-sm" onClick={() => setFnModal({ i, f })}>Edit</button>
                <button className="btn-ghost btn-sm" title="Remove" onClick={() => change({ functions: a.functions.filter((_, j) => j !== i) })}><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            ))}
            <Menu align="left" trigger={<button className="btn-secondary btn-sm"><Plus className="h-3.5 w-3.5" />Add</button>}>
              {catalog.functions.map((t) => <MenuItem key={t.type} icon={Wrench} onClick={() => setFnModal({ i: -1, f: { type: t.type, name: t.type, description: '' } })}>{t.title}</MenuItem>)}
            </Menu>
          </Section>

          <Section icon={BookOpen} title="Knowledge base" badge={(a.knowledge_base_ids || []).length || null} hint="The agent looks up answers here during the conversation.">
            {(kbs || []).map((k) => (
              <label key={k.id} className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brand-600" checked={(a.knowledge_base_ids || []).includes(k.id)} onChange={(e) => change({ knowledge_base_ids: e.target.checked ? [...(a.knowledge_base_ids || []), k.id] : a.knowledge_base_ids.filter((x) => x !== k.id) })} /><span className="flex-1">{k.name}</span><span className="text-xs text-slate-400">{k.docs_count} sources</span></label>
            ))}
            {!(kbs || []).length && <p className="text-xs text-slate-500">No knowledge base yet.</p>}
            <Link to="/knowledge-base" className="btn-secondary btn-sm"><Plus className="h-3.5 w-3.5" />New knowledge base</Link>
          </Section>

          <Section icon={BookMarked} title="Agent handbook" badge={handbookOn.length || null} hint="Ready-made speaking habits. Switch on what fits.">
            {catalog.handbook.map((g) => (
              <div key={g.group}>
                <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">{g.group}</div>
                {g.items.map((it) => (
                  <div key={it.key} className="mb-2"><Toggle checked={handbookOn.includes(it.key)} onChange={(v) => change({ handbook: v ? [...handbookOn, it.key] : handbookOn.filter((k) => k !== it.key) })} label={it.title} description={<>{it.about} <i className="text-slate-400">“{it.example}”</i></>} /></div>
                ))}
              </div>
            ))}
          </Section>

          <Section icon={AudioLines} title="Speech settings">
            <Field label="Background sound"><select className="input" value={S('speech', 'background', 'none')} onChange={(e) => setS('speech', 'background', e.target.value)}><option value="none">None</option><option value="office">Office</option><option value="cafe">Cafe</option><option value="call_center">Call centre</option></select></Field>
            <Slider label="Response wait" min={0} max={2000} step={100} value={S('speech', 'response_wait_ms', 0)} onChange={(v) => setS('speech', 'response_wait_ms', v)} fmt={(v) => `${v} ms`} hint="Extra time to wait after the caller stops talking." />
            <Toggle checked={S('speech', 'dynamic_wait', true)} onChange={(v) => setS('speech', 'dynamic_wait', v)} label="Match the caller's pace" />
            <Slider label="Interruption sensitivity" min={0} max={1} step={0.05} value={S('speech', 'interruption', 0.8)} onChange={(v) => setS('speech', 'interruption', v)} hint="Higher means the agent stops sooner when the caller talks over it." />
            <div className="grid grid-cols-2 gap-2">
              <Field label="Nudge after silence (s)"><input type="number" className="input" value={S('speech', 'reminder_seconds', 10)} onChange={(e) => setS('speech', 'reminder_seconds', Number(e.target.value))} /></Field>
              <Field label="Nudges at most"><input type="number" className="input" value={S('speech', 'reminder_times', 1)} onChange={(e) => setS('speech', 'reminder_times', Number(e.target.value))} /></Field>
            </div>
            <Field label="Say these words like this" hint="One per line: word = how to say it">
              <textarea className="input font-mono text-xs" rows={3} defaultValue={(S('speech', 'pronunciation', []) || []).map((p) => `${p.word} = ${p.say}`).join('\n')} onBlur={(e) => setS('speech', 'pronunciation', Object.entries(unlines(e.target.value)).map(([word, say]) => ({ word, say })))} placeholder="Peers = peerz" />
            </Field>
          </Section>

          <Section icon={FileAudio} title="Transcription settings">
            <Field label="Noise filter"><select className="input" value={S('transcription', 'denoise', 'noise')} onChange={(e) => setS('transcription', 'denoise', e.target.value)}><option value="none">Off</option><option value="noise">Remove noise</option><option value="noise_speech">Remove noise and background voices</option></select></Field>
            <Field label="Mode"><Segmented value={S('transcription', 'mode', 'speed')} onChange={(v) => setS('transcription', 'mode', v)} options={[{ value: 'speed', label: 'Faster' }, { value: 'accuracy', label: 'More accurate' }]} /></Field>
            <Field label="Vocabulary"><select className="input" value={S('transcription', 'vocabulary', 'general')} onChange={(e) => setS('transcription', 'vocabulary', e.target.value)}><option value="general">General</option><option value="medical">Medical</option></select></Field>
            <Field label="Words to listen for" hint="Names and terms to catch, separated by commas."><input className="input" value={S('transcription', 'keywords', '')} onChange={(e) => setS('transcription', 'keywords', e.target.value)} placeholder="Peers Global, Vadodara" /></Field>
          </Section>

          <Section icon={PhoneCall} title="Call settings">
            <Toggle checked={S('call', 'voicemail', false)} onChange={(v) => setS('call', 'voicemail', v)} label="Detect voicemail" description="On outbound calls, notice answering machines." />
            {S('call', 'voicemail', false) && <>
              <Segmented value={S('call', 'voicemail_action', 'hangup')} onChange={(v) => setS('call', 'voicemail_action', v)} options={[{ value: 'hangup', label: 'Hang up' }, { value: 'message', label: 'Leave a message' }]} />
              {S('call', 'voicemail_action') === 'message' && <textarea className="input" rows={2} value={S('call', 'voicemail_message', '')} onChange={(e) => setS('call', 'voicemail_message', e.target.value)} placeholder="Hi {{first_name}}, this is Maya from {{company}}. Please call us back." />}
            </>}
            <Toggle checked={S('call', 'screening', false)} onChange={(v) => setS('call', 'screening', v)} label="Get past call screening" description="Say who is calling when a phone asks." />
            <Toggle checked={S('call', 'ivr_hangup', false)} onChange={(v) => setS('call', 'ivr_hangup', v)} label="Hang up on phone menus" />
            <Toggle checked={S('call', 'keypad', false)} onChange={(v) => setS('call', 'keypad', v)} label="Accept keypad input" description="Callers can press digits, for example an account number." />
            {S('call', 'keypad', false) && <div className="grid grid-cols-3 gap-2">
              <Field label="Wait (s)"><input type="number" step="0.5" className="input" value={S('call', 'keypad_timeout', 2.5)} onChange={(e) => setS('call', 'keypad_timeout', Number(e.target.value))} /></Field>
              <Field label="End key"><input className="input" value={S('call', 'keypad_end_key', '#')} onChange={(e) => setS('call', 'keypad_end_key', e.target.value)} /></Field>
              <Field label="Digits"><input type="number" className="input" value={S('call', 'keypad_digits', 0)} onChange={(e) => setS('call', 'keypad_digits', Number(e.target.value))} /></Field>
            </div>}
            <div className="grid grid-cols-3 gap-2">
              <Field label="End on silence (s)"><input type="number" className="input" value={S('call', 'silence_end_s', 600)} onChange={(e) => setS('call', 'silence_end_s', Number(e.target.value))} /></Field>
              <Field label="Longest (min)"><input type="number" className="input" value={Math.round(S('call', 'max_duration_s', 3600) / 60)} onChange={(e) => setS('call', 'max_duration_s', Number(e.target.value) * 60)} /></Field>
              <Field label="Ring for (s)"><input type="number" className="input" value={S('call', 'ring_s', 30)} onChange={(e) => setS('call', 'ring_s', Number(e.target.value))} /></Field>
            </div>
          </Section>

          <Section icon={ClipboardList} title="After the call" badge={customCount + 3} hint="What AI writes down after each conversation. Summary, success and mood are always on.">
            {(a.post_call || []).map((f, i) => (
              <div key={i} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 dark:border-ink-800">
                <div className="min-w-0 flex-1"><div className="text-sm font-semibold">{f.key}</div><div className="truncate text-xs text-slate-500">{f.type}{f.options?.length ? `: ${f.options.join(', ')}` : ''}{f.about ? ` · ${f.about}` : ''}</div></div>
                {f.builtin ? <Badge>Always</Badge> : <>
                  <button className="btn-ghost btn-sm" onClick={() => setFieldModal({ i, f })}>Edit</button>
                  <button className="btn-ghost btn-sm" title="Remove" onClick={() => change({ post_call: a.post_call.filter((_, j) => j !== i) })}><Trash2 className="h-3.5 w-3.5" /></button>
                </>}
              </div>
            ))}
            <button className="btn-secondary btn-sm" onClick={() => setFieldModal({ i: -1, f: { key: '', type: 'text', about: '', options: [] } })}><Plus className="h-3.5 w-3.5" />Add a field</button>
          </Section>

          <Section icon={Brain} title="Contact memory" hint="The agent remembers each contact between calls and chats.">
            <Toggle checked={S('memory', 'use', true)} onChange={(v) => setS('memory', 'use', v)} label="Use what we know about the contact" />
            <Toggle checked={S('memory', 'save', true)} onChange={(v) => setS('memory', 'save', v)} label="Update the memory after each call" />
          </Section>

          <Section icon={Shield} title="Security and fallback">
            <Field label="Keep"><select className="input" value={S('security', 'storage', 'everything')} onChange={(e) => setS('security', 'storage', e.target.value)}><option value="everything">Everything (transcript and recording)</option><option value="no_recording">Transcript only</option><option value="nothing">Only the analysis</option></select></Field>
            <Field label="Delete calls after (days, 0 keeps them)"><input type="number" className="input" value={S('security', 'retention_days', 0)} onChange={(e) => setS('security', 'retention_days', Number(e.target.value))} /></Field>
            <div><label className="label">Hide in transcripts</label>{[['phone', 'Phone numbers'], ['email', 'Emails'], ['card', 'Card numbers'], ['aadhaar_pan', 'Aadhaar / PAN']].map(([k, l]) => <label key={k} className="mr-3 inline-flex items-center gap-1 text-xs"><input type="checkbox" className="accent-brand-600" checked={(S('security', 'redact', []) || []).includes(k)} onChange={(e) => toggleIn('security', 'redact', k, e.target.checked)} />{l}</label>)}</div>
            <Toggle checked={S('security', 'dnc', true)} onChange={(v) => setS('security', 'dnc', v)} label="Never call numbers on the do-not-call list" />
            <Field label="Default values for variables" hint="Used when a call does not pass them. One per line: name = value">
              <textarea className="input font-mono text-xs" rows={3} defaultValue={lines(S('security', 'default_variables', {}))} onBlur={(e) => setS('security', 'default_variables', unlines(e.target.value))} placeholder="company = Peers Global" />
            </Field>
          </Section>

          <Section icon={Webhook} title="Webhook" hint="We send call events to this address.">
            <Field label="URL"><input className="input" value={S('webhook', 'url', '')} onChange={(e) => setS('webhook', 'url', e.target.value)} placeholder="https://your-server.com/peers-ai" /></Field>
            <Field label="Timeout (s)"><input type="number" className="input" value={S('webhook', 'timeout', 5)} onChange={(e) => setS('webhook', 'timeout', Number(e.target.value))} /></Field>
            <div>{[['call_started', 'Call started'], ['call_ended', 'Call ended'], ['call_analyzed', 'Call analysed']].map(([ev, l]) => <label key={ev} className="mr-3 inline-flex items-center gap-1 text-xs"><input type="checkbox" className="accent-brand-600" checked={(S('webhook', 'events', []) || []).includes(ev)} onChange={(e) => toggleIn('webhook', 'events', ev, e.target.checked)} />{l}</label>)}</div>
          </Section>

          <Section icon={Clock} title="Time zone">
            <select className="input" value={a.timezone || 'Asia/Kolkata'} onChange={(e) => change({ timezone: e.target.value })}>{['Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London', 'America/New_York', 'America/Los_Angeles', 'Australia/Sydney'].map((t) => <option key={t}>{t}</option>)}</select>
          </Section>
        </div>

        <div className="flex w-[310px] shrink-0 min-[1700px]:w-[360px] flex-col border-l border-slate-200 bg-white dark:border-ink-800 dark:bg-ink-900">
          <div className="min-h-0 flex-1"><TestPanel key={a.id} agent={a} beforeStart={flush} onCallEnded={setLastCall} /></div>
          {lastCall?.analysis && (
            <div className="max-h-60 overflow-y-auto border-t border-slate-100 p-3 text-xs scroll-thin dark:border-ink-800">
              <div className="mb-1 flex items-center justify-between font-semibold">After the call<Link className="text-brand-700" to={`/${lastCall.channel === 'chat' ? 'chats' : 'calls'}?open=${lastCall.uid}`}>Open</Link></div>
              <p className="text-slate-600 dark:text-slate-300">{lastCall.analysis.summary}</p>
              <div className="mt-1 flex flex-wrap gap-1"><Badge color={lastCall.analysis.successful ? 'green' : 'red'}>{lastCall.analysis.successful ? 'Successful' : 'Not successful'}</Badge><Badge color={{ positive: 'green', negative: 'red' }[lastCall.analysis.sentiment] || 'gray'}>{lastCall.analysis.sentiment}</Badge></div>
              {Object.entries(lastCall.analysis.custom || {}).map(([k, v]) => <div key={k} className="mt-1"><span className="text-slate-400">{k}:</span> {String(v ?? '—')}</div>)}
            </div>
          )}
        </div>
      </div>

      <WorkflowMap open={map} onClose={() => setMap(false)} agent={a} kbs={kbs || []} phones={agentsData?.phones || []} />
      <ImproveModal open={improve} agent={a} onClose={() => setImprove(false)} onApply={(p) => change({ prompt: p })} />
      <FunctionModal state={fnModal} agents={(agentsData?.agents || []).filter((x) => x.id !== a.id)} catalog={catalog} onClose={() => setFnModal(null)}
        onSave={(f) => { const list = [...(a.functions || [])]; fnModal.i < 0 ? list.push(f) : (list[fnModal.i] = f); change({ functions: list }); setFnModal(null) }} />
      <FieldModal state={fieldModal} onClose={() => setFieldModal(null)}
        onSave={(f) => { const list = [...(a.post_call || [])]; fieldModal.i < 0 ? list.push(f) : (list[fieldModal.i] = f); change({ post_call: list }); setFieldModal(null) }} />
    </div>
  )
}

// Multilingual agents: which language the call starts in, with the opening line written in that language.
const START_LANGS = [['', 'English'], ['hi-IN', 'Hindi'], ['gu-IN', 'Gujarati']]
const START_LINES = {
  'hi-IN': 'नमस्ते {{first_name}}, मैं पीयर्स ग्लोबल से {{agent_name}}, एक एआई जीनी। क्या आपके पास मुझसे बात करने के लिए दो मिनट हैं?',
  'gu-IN': 'નમસ્તે {{first_name}}, હું પીયર્સ ગ્લોબલ તરફથી {{agent_name}}, એક એઆઈ જીની. શું તમારી પાસે મારી સાથે વાત કરવા માટે બે મિનિટ છે?',
}
function StartLanguage({ a, change }) {
  const st = a.settings || {}
  const lang = st.start_language || ''
  const lines = st.welcome_by_language || {}
  const pick = (v) => change({ settings: { ...st, start_language: v || null, welcome_by_language: v && !lines[v] ? { ...lines, [v]: START_LINES[v] } : lines } })
  return (
    <div className="mt-3 border-t border-slate-100 pt-3 dark:border-ink-800">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">Start the call in</span>
        <select aria-label="Start the call in" className="input h-9 w-40 py-1 text-sm" value={lang} onChange={(e) => pick(e.target.value)}>
          {START_LANGS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <span className="text-xs text-slate-500">The agent still changes language when the caller speaks or asks for another one.</span>
      </div>
      {lang && a.welcome_mode === 'ai_first' && <>
        <div className="mt-3 text-xs font-medium text-slate-500">Opening line in {START_LANGS.find(([v]) => v === lang)?.[1]}</div>
        <textarea className="input mt-1" rows={2} value={lines[lang] ?? ''} onChange={(e) => change({ settings: { ...st, welcome_by_language: { ...lines, [lang]: e.target.value } } })} placeholder={START_LINES[lang]} />
      </>}
    </div>
  )
}
