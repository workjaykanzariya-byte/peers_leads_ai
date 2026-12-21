import { useEffect, useRef, useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { Smartphone, PhoneCall, PhoneOff, Info, Mic, Volume2, ListOrdered, Users, Megaphone, Play, Square, CheckCircle2, XCircle, ExternalLink, RefreshCw, Wrench, ChevronDown } from 'lucide-react'
import { get, post } from '../lib/api'
import { Badge, Field, Loading, Modal, PageHeader, useLoad, useToast } from '../components/ui'

// Calls on your own mobile number, through Windows Phone Link and a free virtual audio cable.
// The caller's voice comes from this PC's sound; the agent's voice goes into the call's microphone.
// Audio travels to the voice service in the same format phone carriers use (8 kHz mu-law).
// "Call a list" dials each number through Phone Link, lets the agent talk, hangs up, then moves on.

const RATE = 8000

// Step-by-step setup for a non-technical person. Each step is checked live on this PC by the voice service.
const STEPS = [
  { key: 'phone_link', title: 'Install Phone Link on this laptop', how: 'Phone Link comes with Windows 11. If you cannot find it in the Start menu, install it from the Microsoft Store.', links: [['Get Phone Link (Microsoft Store)', 'https://apps.microsoft.com/detail/9NMPJ99VJBWV']] },
  { key: 'calls_ready', title: 'Connect your Android phone', how: 'On the phone, install "Link to Windows" from the Play Store. Open Phone Link on the laptop, choose Android, and scan the QR code with the phone. Then open the Calls tab in Phone Link and press "Set up". Allow Bluetooth pairing on both, and turn on "Phone calls" for this laptop in the phone\'s Bluetooth settings. Keep Phone Link open on the Calls tab.', links: [['Link to Windows (Play Store)', 'https://play.google.com/store/apps/details?id=com.microsoft.appmanager']] },
  { key: 'cable', title: 'Install the free virtual audio cable', how: 'Download VB-Audio Virtual Cable, unzip it, right-click "VBCABLE_Setup_x64" and choose "Run as administrator", press Install, then restart the laptop. It carries the agent\'s voice into the call.', links: [['Download VB-Cable (free)', 'https://vb-audio.com/Cable/']] },
  { key: 'mic_ok', title: 'Microphone set to CABLE Output', how: 'So the person on the call hears the agent, not your room. Press "Fix it for me", or in Windows Settings > System > Sound, set Input to "CABLE Output".', fix: true },
  { key: 'speaker_ok', title: 'Speakers set to your laptop speakers', how: 'Not "CABLE Input" and not a monitor or TV (Phone Link cannot move the call to the laptop then). Press "Fix it for me", or set Output to your speakers in Windows Settings > System > Sound.', fix: true },
  { key: 'player', title: 'Agent voice player ready', how: 'Part of the Peers AI Phone Helper on this laptop. If it shows red, ask your admin to install the helper (Python with the sounddevice package).' },
]

function SetupGuide() {
  const [st, setSt] = useState(null)
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(false)
  const check = async (fix) => {
    setBusy(true)
    try {
      const r = await fetch(`${helper}/phonelink/${fix ? 'fix' : 'check'}`, { method: 'POST' })
      setSt(r.ok ? await r.json() : { offline: true })
    } catch { setSt({ offline: true }) } finally { setBusy(false) }
  }
  useEffect(() => { check(false) }, [])
  const done = st && !st.offline ? STEPS.filter((x) => st[x.key]).length : 0
  const allOk = done === STEPS.length
  useEffect(() => { if (st && !allOk) setOpen(true) }, [st, allOk])
  return (
    <div className="card mb-4 p-4">
      <button className="flex w-full items-center gap-2 text-left" onClick={() => setOpen(!open)}>
        {allOk ? <CheckCircle2 className="h-5 w-5 text-emerald-600" /> : <Info className="h-5 w-5 text-sky-600" />}
        <div className="flex-1">
          <div className="font-semibold">Set up this laptop for calling</div>
          <div className="text-xs text-slate-500">{!st ? 'Checking this laptop...' : st.offline ? 'The Peers AI Phone Helper is not running on this laptop. Start it, then press Check again.' : allOk ? 'All set. You can start calling.' : `${done} of ${STEPS.length} steps done`}</div>
        </div>
        <ChevronDown className={`h-4 w-4 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="mt-3 space-y-2">
          {STEPS.map((x, i) => {
            const ok = st && !st.offline && st[x.key]
            return (
              <div key={x.key} className="flex gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <div className="pt-0.5">{ok ? <CheckCircle2 className="h-5 w-5 text-emerald-600" /> : <XCircle className="h-5 w-5 text-slate-400" />}</div>
                <div className="flex-1 text-sm">
                  <div className="font-medium">Step {i + 1}. {x.title}{x.key === 'mic_ok' && st?.mic ? <span className="font-normal text-slate-500"> (now: {st.mic})</span> : null}{x.key === 'speaker_ok' && st?.speaker ? <span className="font-normal text-slate-500"> (now: {st.speaker})</span> : null}</div>
                  {!ok && <div className="mt-0.5 text-slate-600 dark:text-slate-300">{x.how}</div>}
                  {!ok && (x.links || x.fix) && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {x.links?.map(([label, url]) => <a key={url} href={url} target="_blank" rel="noreferrer" className="btn-secondary inline-flex items-center gap-1 text-xs"><ExternalLink className="h-3.5 w-3.5" />{label}</a>)}
                      {x.fix && <button className="btn-secondary inline-flex items-center gap-1 text-xs" disabled={busy} onClick={() => check(true)}><Wrench className="h-3.5 w-3.5" />Fix it for me</button>}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
          <button className="btn-secondary inline-flex items-center gap-1 text-xs" disabled={busy} onClick={() => check(false)}><RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />Check again</button>
        </div>
      )}
    </div>
  )
}
const enc = (s) => { // 16-bit sample -> mu-law byte
  const BIAS = 0x84, CLIP = 32635
  const sign = (s >> 8) & 0x80
  if (sign) s = -s
  if (s > CLIP) s = CLIP
  s += BIAS
  let exp = 7
  for (let m = 0x4000; (s & m) === 0 && exp > 0; exp--, m >>= 1);
  const man = (s >> (exp + 3)) & 0x0f
  return ~(sign | (exp << 4) | man) & 0xff
}
const dec = (u) => {
  u = ~u & 0xff
  const sign = u & 0x80, exp = (u >> 4) & 7, man = u & 0x0f
  const s = (((man << 3) + 0x84) << exp) - 0x84
  return (sign ? -s : s) / 32768
}
const b64 = (bytes) => btoa(String.fromCharCode(...bytes))
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
// On the live website the page talks straight to the Phone Helper on this computer (port 8812); on this PC's own app it goes through the app.
const onLiveSite = !['127.0.0.1', 'localhost'].includes(location.hostname)
const helper = onLiveSite ? 'http://127.0.0.1:8812' : '/voice-local'
const voiceUrl = (uid) => (import.meta.env.VITE_VOICE_WS || (onLiveSite ? 'ws://127.0.0.1:8812/stream' : `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/voice-stream`)) + `/phonelink/${uid}`
const phone = (action, number) => fetch(`${helper}/phonelink/${action}${number ? `?number=${encodeURIComponent(number)}` : ''}`, { method: 'POST' }).then((r) => r.text()).catch(() => 'error')
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const parseList = (text) => text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
  const num = (l.match(/\+?\d[\d\s-]{8,}\d/) || [''])[0].replace(/[\s-]/g, '')
  const name = l.replace(num, '').replace(/[\s,;|-]+$/, '').replace(/^[\s,;|-]+/, '').trim()
  return num ? { number: num.length === 10 ? `+91${num}` : num, name } : null
}).filter(Boolean)

export default function PhoneLink() {
  const { data: agentsData, loading } = useLoad(() => get('/agents'), [])
  const [devices, setDevices] = useState({ ins: [], outs: [] })
  const [agentId, setAgentId] = useState('')
  const [number, setNumber] = useState('')
  const [source, setSource] = useState('system')
  const [sink, setSink] = useState('')
  const [state, setState] = useState('idle') // idle | starting | live | list | campaign
  const [lines, setLines] = useState([])
  const [listText, setListText] = useState('')
  const [rows, setRows] = useState([]) // call list progress
  const [pick, setPick] = useState(false)
  const live = useRef(null)
  const stopList = useRef(false)
  const [sp] = useSearchParams()
  const [campId, setCampId] = useState(sp.get('campaign') || '')
  const [camp, setCamp] = useState(null) // the campaign being called: name and counts
  const { data: camps, reload: reloadCamps } = useLoad(() => get('/campaigns?kind=phone_link'), [])
  const toast = useToast()
  const agents = (agentsData?.agents || []).filter((a) => a.channel === 'voice')

  const loadDevices = async () => {
    try { (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach((t) => t.stop()) } catch { /* labels stay hidden without permission */ }
    const all = await navigator.mediaDevices.enumerateDevices()
    const ins = all.filter((d) => d.kind === 'audioinput'), outs = all.filter((d) => d.kind === 'audiooutput')
    setDevices({ ins, outs })
    const cable = outs.find((d) => /cable input/i.test(d.label))
    if (cable) setSink((v) => v || cable.deviceId)
    // The paired phone's call audio shows up as a Bluetooth "Hands-Free" microphone: listen there directly (no screen sharing).
    const hf = ins.find((d) => /hands-free|handsfree/i.test(d.label) && !/rockerz|headset/i.test(d.label))
    if (hf) setSource((v) => (v === 'system' ? hf.deviceId : v))
  }
  useEffect(() => { loadDevices(); return () => { stopList.current = true; endSession() } }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!agentId && agents[0]) setAgentId(String(agents[0].id)) }, [agents.length]) // eslint-disable-line react-hooks/exhaustive-deps

  const log = (text) => setLines((l) => [...l.slice(-60), { text, t: Date.now() + Math.random() }])

  // Audio session: one shared screen/sound capture for all calls; each call gets its own connection.
  const openSession = async () => {
    const stream = source === 'system'
      ? await navigator.mediaDevices.getDisplayMedia({ video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, systemAudio: 'include' })
      : await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: source }, echoCancellation: false, noiseSuppression: false } })
    stream.getVideoTracks().forEach((t) => t.stop())
    if (!stream.getAudioTracks().length) throw new Error('No sound was shared. Choose "Entire screen" and turn on "Also share system audio".')
    const ctx = new AudioContext({ sampleRate: RATE })
    // The agent's voice plays through an audio element pinned to the chosen device (the virtual cable),
    // never through the PC's speakers, so it goes into the call and not back into the agent's ears.
    const out = ctx.createMediaStreamDestination()
    const player = new Audio()
    player.srcObject = out.stream
    if (sink) {
      if (!player.setSinkId) throw new Error('This browser cannot choose where the agent speaks. Use Chrome or Edge.')
      await player.setSinkId(sink)
    }
    await player.play()
    const s = { ctx, stream, out, player, ws: null, playAt: 0, sources: new Set() }
    const src = ctx.createMediaStreamSource(stream)
    const proc = ctx.createScriptProcessor(1024, 1, 1)
    let carry = []
    proc.onaudioprocess = (e) => {
      const ws = s.ws
      if (!ws || ws.readyState !== 1) { carry = []; return }
      const f = e.inputBuffer.getChannelData(0)
      for (let i = 0; i < f.length; i++) carry.push(enc(Math.max(-1, Math.min(1, f[i])) * 32767 | 0))
      while (carry.length >= 160) ws.send(JSON.stringify({ event: 'media', media: { payload: b64(carry.splice(0, 160)) } }))
    }
    const mute = ctx.createGain(); mute.gain.value = 0
    src.connect(proc); proc.connect(mute); mute.connect(ctx.destination)
    s.proc = proc
    stream.getAudioTracks()[0].onended = () => { stopList.current = true; s.ws?.close(); endSession() }
    live.current = s
    return s
  }
  const endSession = () => {
    const s = live.current; live.current = null
    if (s) {
      try { s.proc?.disconnect() } catch { /* ignore */ }
      s.stream?.getTracks().forEach((t) => t.stop())
      try { s.player?.pause() } catch { /* ignore */ }
      s.ctx?.close().catch(() => {})
    }
    setState('idle')
  }

  // Connect the agent to one call. Resolves when the agent's connection closes.
  const connect = (s, call, { waitHello, to }) => new Promise((resolve) => {
    const ws = new WebSocket(voiceUrl(call.uid))
    s.ws = ws
    s.playAt = 0; s.answered = false
    let heard = false
    ws.onopen = () => ws.send(JSON.stringify({ event: 'start', start: { streamSid: call.uid, callSid: call.uid, customParameters: { to: to || '', wait_hello: waitHello ? '1' : '0', local_out: '1' } } }))
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data)
      if (d.event === 'heard') { s.answered = true; return }
      if (d.event === 'media') {
        heard = true
        const bytes = unb64(d.media.payload)
        const buf = s.ctx.createBuffer(1, bytes.length, RATE)
        const ch = buf.getChannelData(0)
        for (let i = 0; i < bytes.length; i++) ch[i] = dec(bytes[i])
        const node = s.ctx.createBufferSource(); node.buffer = buf; node.connect(s.out)
        s.playAt = Math.max(s.playAt, s.ctx.currentTime + 0.05)
        node.start(s.playAt); s.playAt += buf.duration
        s.sources.add(node); node.onended = () => s.sources.delete(node)
      } else if (d.event === 'mark') {
        const ms = Math.max(0, (s.playAt - s.ctx.currentTime) * 1000)
        setTimeout(() => ws.readyState === 1 && ws.send(JSON.stringify({ event: 'mark', mark: d.mark })), ms)
      } else if (d.event === 'clear') {
        s.sources.forEach((n) => { try { n.stop() } catch { /* already done */ } }); s.sources.clear(); s.playAt = 0
      }
    }
    ws.onclose = () => { if (s.ws === ws) s.ws = null; resolve({ heard }) }
    ws.onerror = () => toast('Could not reach the voice service. Is it running (port 8812)?', 'error')
  })
  const hangUp = (ws, reason) => { if (ws?.readyState === 1) { ws.send(JSON.stringify({ event: 'stop', reason })); ws.close() } }

  // Start a call on the server. Genie's GPU sleeps when nobody calls; then the server answers 503 and wakes it up (about 1 minute),
  // so wait and try again instead of giving up.
  const startCall = async (body) => {
    for (let t = 0; ; t++) {
      try { return await post('/calls/start', body) } catch (e) {
        if (e.status !== 503 || t >= 24 || stopList.current) throw e
        if (t === 0) log('Genie is waking up, about 1 minute. The call starts by itself.')
        await wait(10000)
      }
    }
  }

  // One call you started or answered yourself in Phone Link.
  const startOne = async () => {
    if (!agentId) return toast('Pick an agent first', 'error')
    setState('starting'); setLines([])
    try {
      const s = await openSession()
      const { call } = await startCall({ agent_id: Number(agentId), channel: 'phone_link', number, test: false })
      setState('live'); log('Agent connected. Talk on the call.')
      await connect(s, call, { waitHello: false, to: number })
      log('Call ended.')
    } catch (e) { toast(e.message || 'Could not start', 'error') }
    endSession()
  }

  // One person: dial, wait for an answer, let the agent talk, hang up. Used by "Call a list" and by campaigns.
  const callOne = async (s, { number, name, agentId: aid, campaignId }) => {
    let uid = null
    try {
      const { call } = await startCall({ agent_id: Number(aid), channel: 'phone_link', number, test: false, variables: name ? { name } : {}, ...(campaignId ? { campaign_id: Number(campaignId) } : {}) })
      uid = call.uid
      const result = await phone('dial', number)
      if (!/dialing/.test(result)) throw new Error(`Phone Link could not dial: ${result}`)
      const done = connect(s, call, { waitHello: true, to: number })
      // Watch the call: no answer within 45 s, the other side hangs up, or 10 minutes pass.
      const started = Date.now()
      let answered = false, finished = false, inCallSeen = false
      done.then(() => { finished = true })
      while (!finished && !stopList.current) {
        await wait(4000)
        const st = await phone('state')
        if (st === 'in_call') inCallSeen = true
        if (!answered && rowsHeard(s)) answered = true
        if (inCallSeen && st === 'idle') { log('The other side hung up.'); hangUp(s.ws, 'user_hangup'); break }
        if (!answered && Date.now() - started > 45000) { log('No answer.'); hangUp(s.ws, 'no_answer'); break }
        if (Date.now() - started > 10 * 60000) { log('Call reached 10 minutes.'); hangUp(s.ws, 'max_duration'); break }
      }
      if (stopList.current) hangUp(s.ws, 'user_hangup')
      await done
      await wait(1500)
      await phone('hangup')
      return { uid, answered }
    } catch (e) {
      log(e.message)
      hangUp(s.ws, 'error'); await phone('hangup')
      return { uid, answered: false, failed: true, error: e.message }
    }
  }

  // A campaign: ask for the next person, call them, report what happened, and go on until everyone is called.
  const startCampaign = async () => {
    const c = (camps || []).find((x) => String(x.id) === String(campId))
    if (!c) return toast('Choose a campaign first', 'error')
    if (!c.agent?.id && !c.agent_id) return toast('This campaign has no agent. Edit it and pick one.', 'error')
    if ((await phone('state')) === 'error') return toast('The voice service is not running on this PC (port 8812).', 'error')
    stopList.current = false
    setLines([]); setState('starting')
    let s
    try { s = await openSession() } catch (e) { toast(e.message || 'Could not start', 'error'); return endSession() }
    setState('campaign')
    let first = true, made = 0
    setCamp({ name: c.name, made: 0, left: c.waiting_count })
    while (!stopList.current) {
      let n
      try { n = await post(`/campaigns/${c.id}/next`, { start: first }) } catch (e) { log(e.message || 'Could not get the next person.'); break }
      first = false
      if (n.paused || n.done) { log(n.message); break }
      if (n.wait) {
        log(n.message)
        // Wait here and look again: retries come due, and calling hours start again.
        for (let t = 0; t < (n.wait === 'outside_hours' ? 300 : 60) && !stopList.current; t++) await wait(1000)
        continue
      }
      const who = n.name || n.contact.phone
      log(`Calling ${who}${n.row.attempts > 1 ? ` (try ${n.row.attempts})` : ''}… ${n.left} more waiting.`)
      setCamp({ name: c.name, made, left: n.left, who })
      const res = await callOne(s, { number: n.contact.phone, name: n.name, agentId: c.agent_id || c.agent?.id, campaignId: c.id })
      try { await post(`/campaigns/${c.id}/rows/${n.row.id}/result`, { call_uid: res.uid, answered: !!res.answered, failed: !!res.failed }) } catch { /* the campaign page fixes rows left open */ }
      made++
      setCamp({ name: c.name, made, left: n.left, who: null })
      log(res.failed ? `Could not call ${who}.` : res.answered ? `Finished with ${who}.` : `${who} did not answer.`)
      if (!stopList.current) { log(`Next call in ${n.gap_sec} seconds.`); for (let t = 0; t < n.gap_sec && !stopList.current; t++) await wait(1000) }
    }
    log(stopList.current ? 'Stopped. Press Start to go on from the next person.' : 'Campaign calling stopped. See the report for results.')
    reloadCamps(); endSession()
  }

  // A list: dial, wait for an answer, let the agent talk, hang up, next.
  const startList = async () => {
    const list = parseList(listText)
    if (!agentId) return toast('Pick an agent first', 'error')
    if (!list.length) return toast('Add at least one number', 'error')
    if ((await phone('state')) === 'error') return toast('The voice service is not running on this PC (port 8812).', 'error')
    stopList.current = false
    setRows(list.map((r) => ({ ...r, status: 'waiting' })))
    setLines([]); setState('starting')
    let s
    try { s = await openSession() } catch (e) { toast(e.message || 'Could not start', 'error'); return endSession() }
    setState('list')
    const mark = (i, status, extra = {}) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, status, ...extra } : r)))
    for (let i = 0; i < list.length && !stopList.current; i++) {
      const row = list[i]
      mark(i, 'calling')
      log(`Calling ${row.name || row.number}…`)
      const res = await callOne(s, { number: row.number, name: row.name, agentId })
      mark(i, res.failed ? 'failed' : res.answered ? 'done' : 'no answer', { uid: res.uid })
      if (i < list.length - 1 && !stopList.current) { log('Next call in 10 seconds.'); await wait(10000) }
    }
    log(stopList.current ? 'Stopped.' : 'List finished. Transcripts are in Call history.')
    endSession()
  }
  const rowsHeard = (s) => s.answered || s.playAt > 0 // the agent has started speaking, so the person answered

  const addContacts = (cs) => {
    const extra = cs.map((c) => `${[c.first_name, c.last_name].filter(Boolean).join(' ')}, ${c.phone}`).join('\n')
    setListText((t) => [t.trim(), extra].filter(Boolean).join('\n'))
    setPick(false)
  }

  if (loading) return <Loading />
  const hasCable = devices.outs.some((d) => /cable input/i.test(d.label))
  const busy = state !== 'idle'
  return (
    <div>
      <PageHeader icon={Smartphone} title="Phone Link" subtitle="Let an agent talk on calls from your own mobile number, through Windows Phone Link on this PC. No calling provider needed." />
      <SetupGuide />
      <div className="card mb-4 space-y-3 border-2 border-brand-200 p-4 dark:border-brand-900">
        <div className="flex items-center gap-2 text-sm font-semibold"><Megaphone className="h-4 w-4" />Call a campaign<span className="flex-1" /><Link to="/campaigns" className="text-xs font-normal text-brand-700 hover:underline dark:text-brand-300">All campaigns and reports</Link></div>
        {!(camps || []).length ? <p className="text-sm text-slate-500">No campaigns yet. <Link className="text-brand-700 hover:underline dark:text-brand-300" to="/campaigns/new">Make a campaign</Link> to call a list of people with an agent and get a report.</p> : (
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Campaign" className="min-w-64 flex-1">
              <select className="input" value={campId} onChange={(e) => setCampId(e.target.value)} disabled={busy}>
                <option value="">Choose a campaign</option>
                {(camps || []).map((c) => <option key={c.id} value={c.id}>{c.name} · {c.agent?.name || 'no agent'} · {c.waiting_count} to call</option>)}
              </select>
            </Field>
            {state === 'campaign'
              ? <button className="btn-danger" onClick={() => { stopList.current = true; hangUp(live.current?.ws, 'user_hangup') }}><Square className="h-4 w-4" />Stop</button>
              : <button className="btn-primary" onClick={startCampaign} disabled={busy || !campId}><Play className="h-4 w-4" />Start calling</button>}
            {campId && <Link className="btn-secondary" to={`/campaigns/${campId}`}>Report</Link>}
          </div>
        )}
        {state === 'campaign' && camp && <div className="rounded-xl bg-brand-50 p-3 text-sm dark:bg-brand-900/20"><b>{camp.name}</b>: {camp.who ? `talking to ${camp.who}` : 'between calls'} · {camp.made} calls made now · {camp.left} more waiting. Keep this page open.</div>}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card space-y-3 p-4">
          <Field label="Agent"><select className="input" value={agentId} onChange={(e) => setAgentId(e.target.value)} disabled={busy}>{agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
          <Field label={<span className="inline-flex items-center gap-1"><Mic className="h-3.5 w-3.5" />Caller's voice comes from</span>}>
            <select className="input" value={source} onChange={(e) => setSource(e.target.value)} disabled={busy}>
              <option value="system">This PC's sound (recommended: share screen with system audio)</option>
              {devices.ins.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Recording device'}</option>)}
            </select>
          </Field>
          <Field label={<span className="inline-flex items-center gap-1"><Volume2 className="h-3.5 w-3.5" />Agent's voice goes to</span>} hint={hasCable ? 'CABLE Input found.' : 'CABLE Input not found: install VB-Audio Virtual Cable, then reload this page.'}>
            <select className="input" value={sink} onChange={(e) => setSink(e.target.value)} disabled={busy}>
              <option value="">Default speakers (for a quick check only)</option>
              {devices.outs.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Output device'}</option>)}
            </select>
          </Field>
          <p className="text-xs text-slate-500">When Chrome asks what to share, pick <b>Entire screen</b> and turn on <b>Also share system audio</b>. That is how the agent hears the other person.</p>
        </div>

        <div className="card space-y-3 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold"><ListOrdered className="h-4 w-4" />Call a list, one by one</div>
          <Field label="Numbers to call" hint="One per line, optionally with a name: Rahul Shah, 98765 43210. 10-digit numbers get +91.">
            <textarea className="input min-h-28 font-mono text-xs" value={listText} onChange={(e) => setListText(e.target.value)} disabled={busy} placeholder={'Rahul Shah, 98765 43210\n+91 91234 56789'} />
          </Field>
          <div className="flex flex-wrap items-center gap-2">
            <button className="btn-secondary" onClick={() => setPick(true)} disabled={busy}><Users className="h-4 w-4" />Add from contacts</button>
            {state === 'list'
              ? <button className="btn-danger" onClick={() => { stopList.current = true; hangUp(live.current?.ws, 'user_hangup') }}><Square className="h-4 w-4" />Stop after this call</button>
              : <button className="btn-primary" onClick={startList} disabled={busy}><Play className="h-4 w-4" />Start calling</button>}
            <span className="text-xs text-slate-500">{parseList(listText).length} numbers</span>
          </div>
          {!!rows.length && (
            <table className="table text-sm"><tbody>{rows.map((r, i) => (
              <tr key={i}><td>{r.name || '—'}</td><td className="font-mono text-xs">{r.number}</td>
                <td><Badge color={r.status === 'done' ? 'green' : r.status === 'calling' ? 'amber' : r.status === 'failed' ? 'red' : 'gray'}>{r.status}</Badge></td></tr>
            ))}</tbody></table>
          )}
        </div>

        <div className="card space-y-3 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold"><PhoneCall className="h-4 w-4" />Join a call you are already on</div>
          <Field label="Number on the call (optional)" hint="Saved on the call so it shows in Call history."><input className="input" value={number} onChange={(e) => setNumber(e.target.value)} placeholder="98765 43210" disabled={busy} /></Field>
          <div className="flex items-center gap-2">
            {state === 'idle'
              ? <button className="btn-primary" onClick={startOne}><PhoneCall className="h-4 w-4" />Connect agent to the call</button>
              : state === 'live' ? <button className="btn-danger" onClick={() => hangUp(live.current?.ws, 'user_hangup')}><PhoneOff className="h-4 w-4" />Disconnect agent</button> : null}
            <Badge color={state === 'live' || state === 'list' || state === 'campaign' ? 'green' : state === 'starting' ? 'amber' : 'gray'}>{state === 'live' ? 'Agent on the call' : state === 'list' ? 'Calling the list' : state === 'campaign' ? 'Calling the campaign' : state === 'starting' ? 'Connecting…' : 'Not connected'}</Badge>
          </div>
        </div>

        <div className="card p-4">
          <div className="mb-2 text-sm font-semibold">Activity</div>
          {!lines.length ? <p className="text-sm text-slate-500">Nothing yet. Full transcripts are saved in Call history after each call.</p>
            : <ul className="space-y-1 text-sm">{lines.map((l) => <li key={l.t}><span className="text-slate-500">{new Date(l.t).toLocaleTimeString()}</span> {l.text}</li>)}</ul>}
        </div>
      </div>
      <ContactPicker open={pick} onClose={() => setPick(false)} onPick={addContacts} />
    </div>
  )
}

function ContactPicker({ open, onClose, onPick }) {
  const { data, loading } = useLoad(() => (open ? get('/contacts?per_page=200') : Promise.resolve(null)), [open])
  const [sel, setSel] = useState({})
  const list = (data?.data || []).filter((c) => c.phone && !c.do_not_call)
  const chosen = list.filter((c) => sel[c.id])
  return (
    <Modal open={open} onClose={onClose} title="Add from contacts" subtitle="Contacts with a phone number who are not on the do-not-call list."
      footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!chosen.length} onClick={() => { onPick(chosen); setSel({}) }}>Add {chosen.length || ''}</button></>}>
      {loading ? <Loading /> : !list.length ? <p className="text-sm text-slate-500">No contacts with a phone number yet. Add them on the Contacts page.</p> : (
        <div className="max-h-96 space-y-1 overflow-y-auto">
          <label className="flex items-center gap-2 border-b pb-2 text-sm font-medium"><input type="checkbox" checked={chosen.length === list.length} onChange={(e) => setSel(e.target.checked ? Object.fromEntries(list.map((c) => [c.id, true])) : {})} />Select all</label>
          {list.map((c) => (
            <label key={c.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!sel[c.id]} onChange={(e) => setSel((s) => ({ ...s, [c.id]: e.target.checked }))} />{[c.first_name, c.last_name].filter(Boolean).join(' ') || 'No name'}<span className="font-mono text-xs text-slate-500">{c.phone}</span></label>
          ))}
        </div>
      )}
    </Modal>
  )
}
