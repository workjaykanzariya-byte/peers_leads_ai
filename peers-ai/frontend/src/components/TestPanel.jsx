import { useEffect, useRef, useState } from 'react'
import { Mic, MicOff, PhoneCall, PhoneOff, Send, MessageSquare, AudioLines, RotateCcw, Zap, Wrench, FlaskConical } from 'lucide-react'
import { post } from '../lib/api'
import { Segmented, Spinner, cx, useToast } from './ui'
import SimTests from './SimTests'

const SR = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null

function pickVoice(lang, name) {
  const voices = window.speechSynthesis?.getVoices() || []
  return voices.find((v) => v.name === name) || voices.find((v) => v.lang === lang) || voices.find((v) => v.lang?.startsWith((lang || 'en').slice(0, 2))) || null
}

/** Talk to an agent in the browser: a voice call (your mic + browser voice) or a text chat. Free, no phone number needed. */
export default function TestPanel({ agent, beforeStart, onCallEnded }) {
  const [mode, setMode] = useState(agent?.channel === 'chat' ? 'chat' : 'audio')
  const [call, setCall] = useState(null)
  const [lines, setLines] = useState([])
  const [state, setState] = useState('idle') // idle | starting | listening | thinking | speaking | ended
  const [interim, setInterim] = useState('')
  const [text, setText] = useState('')
  const [vars, setVars] = useState('')
  const [muted, setMuted] = useState(false)
  const rec = useRef(null)
  const live = useRef({ call: null, state: 'idle', muted: false })
  const bottom = useRef(null)
  const toast = useToast()
  live.current.muted = muted

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) }, [lines, interim])
  useEffect(() => () => hangup(true), []) // stop on leave
  useEffect(() => { window.speechSynthesis?.getVoices() }, [])

  const set = (s) => { live.current.state = s; setState(s) }
  const add = (l) => setLines((x) => [...x, l])

  const speak = (t) => new Promise((resolve) => {
    if (!t || !window.speechSynthesis) return resolve()
    const u = new SpeechSynthesisUtterance(t)
    const v = pickVoice(agent.language, agent.voice?.name)
    if (v) u.voice = v
    u.lang = v?.lang || agent.language || 'en-IN'
    u.rate = Number(agent.voice?.rate || agent.settings?.speech?.speed || 1)
    u.pitch = Number(agent.voice?.pitch || 1)
    u.onend = resolve
    u.onerror = resolve
    window.speechSynthesis.cancel()
    window.speechSynthesis.speak(u)
  })

  const listen = () => {
    if (!SR || live.current.state === 'ended' || !live.current.call) return
    set('listening')
    if (live.current.muted) return
    try { rec.current?.start() } catch { /* already started */ }
  }

  const agentSays = async (t) => {
    add({ role: 'agent', text: t })
    if (mode === 'audio') { set('speaking'); await speak(t) }
  }

  const parseVars = () => {
    try { return vars.trim() ? JSON.parse(vars) : {} } catch { toast('Variables must be JSON, like {"first_name":"Jay"}', 'error'); throw new Error('bad vars') }
  }

  const start = async () => {
    if (mode === 'audio' && !SR) { toast('Voice test needs Chrome or Edge (speech recognition). Use Chat for now.', 'error'); return }
    let v
    try { v = parseVars() } catch { return }
    try { await beforeStart?.() } catch { return }
    setLines([]); set('starting')
    if (mode === 'audio') {
      const r = new SR()
      r.lang = agent.language === 'multi' ? 'en-IN' : (agent.language || 'en-IN')
      r.continuous = false
      r.interimResults = true
      r.onresult = (e) => {
        let fin = '', mid = ''
        for (let i = e.resultIndex; i < e.results.length; i++) (e.results[i].isFinal ? (fin += e.results[i][0].transcript) : (mid += e.results[i][0].transcript))
        setInterim(mid)
        if (fin.trim()) { setInterim(''); userSays(fin.trim()) }
      }
      r.onend = () => { if (live.current.state === 'listening') setTimeout(listen, 150) }
      r.onerror = (e) => { if (e.error === 'not-allowed') { toast('Allow the microphone to talk to your agent.', 'error'); hangup() } }
      rec.current = r
    }
    try {
      const res = await post('/calls/start', { agent_id: agent.id, channel: mode === 'audio' ? 'web_call' : 'chat', variables: v })
      live.current.call = res.call
      setCall(res.call)
      if (res.welcome) await agentSays(res.welcome)
      if (mode === 'audio') listen(); else set('listening')
    } catch (e) { toast(e.message, 'error'); set('idle') }
  }

  const userSays = async (t) => {
    const c = live.current.call
    if (!c || live.current.state === 'thinking') return
    try { rec.current?.stop() } catch { /* ignore */ }
    add({ role: 'user', text: t })
    set('thinking')
    try {
      const r = await post(`/calls/${c.uid}/turn`, { text: t })
      r.actions?.forEach((a) => a.type !== 'end_call' && add({ role: 'action', text: a.type === 'save' ? `Saved ${a.key}: ${a.value}` : a.type === 'tool' ? `Ran ${a.name}` : a.type.replace(/_/g, ' ') + (a.value ? `: ${a.value}` : '') }))
      if (r.reply) await agentSays(r.reply)
      add({ role: 'meta', text: `${(r.latency_ms / 1000).toFixed(1)}s` })
      if (r.end) { add({ role: 'action', text: r.end === 'end_call' ? 'Agent ended the call' : 'Call transferred' }); await hangup(false, r.end) } else if (mode === 'audio') listen(); else set('listening')
    } catch (e) { toast(e.message, 'error'); mode === 'audio' ? listen() : set('listening') }
  }

  const hangup = async (silent = false, reason = 'user_hangup') => {
    const c = live.current.call
    live.current.call = null
    set('ended')
    try { rec.current?.abort() } catch { /* ignore */ }
    window.speechSynthesis?.cancel()
    if (!c) { set('idle'); return }
    try {
      const res = await post(`/calls/${c.uid}/end`, { reason })
      if (!silent) onCallEnded?.(res)
    } catch { /* ignore */ }
  }

  const sendChat = (e) => { e.preventDefault(); if (text.trim()) { userSays(text.trim()); setText('') } }
  const active = call && state !== 'ended' && state !== 'idle'
  const statusText = { starting: 'Connecting…', listening: mode === 'audio' ? (muted ? 'Muted' : 'Listening… speak now') : 'Your turn', thinking: 'Agent is thinking…', speaking: 'Agent is speaking…', ended: 'Call ended', idle: '' }[state]

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-ink-800">
        <div className="whitespace-nowrap text-sm font-semibold">Test your agent</div>
        <Segmented value={mode} onChange={(m) => !active && setMode(m)} options={[{ value: 'audio', label: <span className="flex items-center gap-1"><AudioLines className="hidden h-3.5 w-3.5 min-[1700px]:block" />Voice</span> }, { value: 'chat', label: <span className="flex items-center gap-1"><MessageSquare className="hidden h-3.5 w-3.5 min-[1700px]:block" />Chat</span> }, { value: 'tests', label: <span className="flex items-center gap-1"><FlaskConical className="hidden h-3.5 w-3.5 min-[1700px]:block" />Tests</span> }]} />
      </div>
      {mode === 'tests' ? <div className="min-h-0 flex-1 p-4"><SimTests agent={agent} beforeStart={beforeStart} /></div> : <>
      <div className="flex-1 space-y-2 overflow-y-auto p-4 scroll-thin">
        {!lines.length && state === 'idle' && (
          <div className="py-8 text-center text-sm text-slate-500">
            <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full bg-brand-50 text-brand-700 dark:bg-ink-800">{mode === 'audio' ? <PhoneCall className="h-6 w-6" /> : <MessageSquare className="h-6 w-6" />}</div>
            {mode === 'audio' ? 'Start a call and talk through your microphone. The agent answers out loud.' : 'Start a chat and type like a customer would.'}
            <div className="mt-1 text-xs text-slate-400">Runs on your own AI model. No phone number needed.</div>
          </div>
        )}
        {lines.map((l, i) => l.role === 'meta' ? <div key={i} className="flex justify-end text-[10px] text-slate-400"><Zap className="mr-0.5 h-3 w-3" />{l.text}</div>
          : l.role === 'action' ? <div key={i} className="flex items-center justify-center gap-1 text-xs font-medium text-violet-600"><Wrench className="h-3 w-3" />{l.text}</div>
            : (
              <div key={i} className={cx('flex', l.role === 'user' ? 'justify-end' : 'justify-start')}>
                <div className={cx('max-w-[85%] rounded-2xl px-3 py-2 text-sm', l.role === 'user' ? 'bg-brand-700 text-white' : 'bg-slate-100 dark:bg-ink-800')}>{l.text}</div>
              </div>
            ))}
        {interim && <div className="flex justify-end"><div className="max-w-[85%] rounded-2xl bg-brand-100 px-3 py-2 text-sm italic text-brand-900">{interim}…</div></div>}
        <div ref={bottom} />
      </div>
      <div className="border-t border-slate-100 p-3 dark:border-ink-800">
        {statusText && <div className="mb-2 flex items-center justify-center gap-1.5 text-xs text-slate-500">{['thinking', 'starting'].includes(state) && <Spinner className="h-3 w-3" />}{state === 'listening' && mode === 'audio' && !muted && <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" />}{statusText}</div>}
        {!active ? (
          <div className="space-y-2">
            <details className="text-xs"><summary className="cursor-pointer text-slate-500">Test variables</summary>
              <textarea className="input mt-1 font-mono text-xs" rows={3} placeholder='{"first_name": "Jay", "company": "Peers Global"}' value={vars} onChange={(e) => setVars(e.target.value)} />
            </details>
            <button className="btn-primary w-full" onClick={start}>{call ? <RotateCcw className="h-4 w-4" /> : mode === 'audio' ? <PhoneCall className="h-4 w-4" /> : <MessageSquare className="h-4 w-4" />}{call ? 'Test again' : mode === 'audio' ? 'Start test call' : 'Start test chat'}</button>
          </div>
        ) : mode === 'audio' ? (
          <div className="flex gap-2">
            <button className="btn-secondary flex-1" onClick={() => { setMuted(!muted); if (!muted) { try { rec.current?.stop() } catch { /* */ } } else setTimeout(listen, 50) }}>{muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}{muted ? 'Unmute' : 'Mute'}</button>
            <button className="btn-danger flex-1" onClick={() => hangup()}><PhoneOff className="h-4 w-4" />End call</button>
          </div>
        ) : (
          <form onSubmit={sendChat} className="flex gap-2">
            <input className="input" autoFocus placeholder="Type a message…" value={text} onChange={(e) => setText(e.target.value)} disabled={state === 'thinking'} />
            <button className="btn-primary" disabled={state === 'thinking'}><Send className="h-4 w-4" /></button>
            <button type="button" className="btn-secondary" title="End chat" onClick={() => hangup()}><PhoneOff className="h-4 w-4" /></button>
          </form>
        )}
      </div>
      </>}
    </div>
  )
}
