// Peers AI voice service: connects a real phone call to an agent.
// Phone provider (Twilio media stream) -> Deepgram speech-to-text -> Peers AI agent -> Deepgram Aura voice -> caller.
// Start: npm install, then node server.js. Needs a public https/wss address (server or tunnel), set as
// "Voice service address" in Peers AI Settings > Calling. Keys live in Peers AI Settings, not here.
import http from 'node:http'
import https from 'node:https'
import { WebSocketServer, WebSocket } from 'ws'
import fs from 'node:fs'
import { execFile, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// Read VOICE_SECRET and the API address from the backend .env (no secrets in this file).
const env = Object.fromEntries(fs.readFileSync(new URL('../backend/.env', import.meta.url), 'utf8')
  .split(/\r?\n/).filter((l) => l && !l.startsWith('#') && l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^"|"$/g, '')]))
// peers-ai/.env.live (not in git), when present, sends calls to the live server so every computer sees them.
const liveFile = new URL('../.env.live', import.meta.url)
const live = fs.existsSync(liveFile) ? Object.fromEntries(fs.readFileSync(liveFile, 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('#') && l.includes('='))
  .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')])) : {}
const API = process.env.PAI_API || (live.PAI_API ? `${live.PAI_API.replace(/\/$/, '')}/api` : 'http://127.0.0.1:8811/api')
const SECRET = (live.PAI_API && live.VOICE_SECRET) || env.VOICE_SECRET || ''
if (live.PAI_API) console.log(`Calls go to the live server: ${live.PAI_API}`)
const PORT = Number(process.env.VOICE_PORT || 8812)

const api = async (path, body) => {
  const r = await fetch(`${API}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Voice-Secret': SECRET }, body: JSON.stringify(body || {}) })
  if (!r.ok) throw new Error(`${path}: ${r.status}`)
  return r.json()
}

// Call recording: both sides as 8 kHz mu-law, mixed into one WAV at the end.
const MU = (() => { const t = new Int16Array(256); for (let i = 0; i < 256; i++) { const u = ~i & 0xff, e = (u >> 4) & 7, m = u & 15; const v = (((m << 3) + 0x84) << e) - 0x84; t[i] = u & 0x80 ? -v : v } return t })()
// HD calls (her voice is 16-bit sound at 16 kHz): the recording is 16 kHz too. Places are always counted in 8 kHz samples.
const recorder = () => {
  const caller = [], agent = [] // agent: [{ at: sample, audio: Buffer }]
  let heard = 0, agentEnd = 0, per = 1 // per: bytes of her voice for each 8 kHz sample
  return {
    caller(buf) { caller.push(buf); heard += buf.length },
    hd() { per = 4 },
    agent(buf) { const at = Math.max(heard, agentEnd); agent.push({ at, audio: buf }); agentEnd = at + buf.length / per },
    cut() { // the agent was interrupted: drop what was not played yet
      for (const a of agent) if (a.at + a.audio.length / per > heard) a.audio = a.audio.subarray(0, Math.max(0, Math.floor(heard - a.at)) * per)
      agentEnd = Math.min(agentEnd, heard)
    },
    wav() {
      const x = per === 4 ? 2 : 1, n = Math.ceil(Math.max(heard, agentEnd)) * x
      if (n < 8000 * x) return null
      const mix = new Int32Array(n)
      let o = 0
      let last = 0
      for (const b of caller) {
        if (x === 2) for (let i = 0; i < b.length; i++) { const v = MU[b[i]]; mix[(o + i) * 2] += (last + v) >> 1; mix[(o + i) * 2 + 1] += v; last = v }
        else for (let i = 0; i < b.length; i++) mix[o + i] += MU[b[i]]
        o += b.length
      }
      for (const a of agent) {
        if (x === 2) for (let i = 0, at = Math.round(a.at * 2); i + 1 < a.audio.length; i += 2) mix[at + i / 2] += a.audio.readInt16LE(i)
        else for (let i = 0; i < a.audio.length; i++) mix[a.at + i] += MU[a.audio[i]]
      }
      const out = Buffer.alloc(44 + n * 2)
      out.write('RIFF', 0); out.writeUInt32LE(36 + n * 2, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22)
      out.writeUInt32LE(8000 * x, 24); out.writeUInt32LE(16000 * x, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 2, 40)
      for (let i = 0; i < n; i++) out.writeInt16LE(Math.max(-32768, Math.min(32767, mix[i])), 44 + i * 2)
      return out
    },
  }
}

// Which Indian language a reply is written in, from its script.
const SCRIPTS = [[/[\u0A80-\u0AFF]/, 'gu-IN'], [/[\u0900-\u097F]/, 'hi-IN'], [/[\u0980-\u09FF]/, 'bn-IN'], [/[\u0A00-\u0A7F]/, 'pa-IN'],
  [/[\u0B80-\u0BFF]/, 'ta-IN'], [/[\u0C00-\u0C7F]/, 'te-IN'], [/[\u0C80-\u0CFF]/, 'kn-IN'], [/[\u0D00-\u0D7F]/, 'ml-IN']]
const indianLang = (text) => SCRIPTS.find(([re]) => re.test(text))?.[1]
const SARVAM_VOICE = { 'gu-IN': 'pooja_gu_conversational' }

// Text to 8 kHz mu-law: Deepgram Aura for English, Sarvam for Indian languages.
const LOCAL_AI = process.env.LOCAL_AI || 'http://127.0.0.1:8814' // free speech models on this PC (local_ai.py)
// An agent may use the same speech models on a rented GPU instead (call.speech: { url, key }); without it, this PC is used.
const speechUrl = (call) => call.speech.url
// Calls to the rented GPU share open connections: a new secure connection for every sentence costs up to 0.7 s.
const keepOpen = new https.Agent({ keepAlive: true, maxSockets: 8 })
// onPart: gets the sound while it is still being made; returning false stops it.
const gpuPost = (url, headers, body, again = true, onPart = null) => new Promise((ok, fail) => {
  const q = https.request(url, { method: 'POST', agent: keepOpen, timeout: 60000, headers: { ...headers, 'Content-Length': Buffer.byteLength(body) } }, (r) => {
    const parts = []
    r.on('data', (d) => { parts.push(d); if (onPart && r.statusCode < 300 && onPart(d) === false) q.destroy(new Error('interrupted')) }); r.on('error', fail); r.on('aborted', () => fail(new Error('the voice stopped halfway')))
    r.on('end', () => ok({ ok: r.statusCode < 300, status: r.statusCode, statusText: r.statusMessage, body: Buffer.concat(parts) }))
  })
  q.on('timeout', () => q.destroy(new Error('the GPU did not answer in time')))
  // An idle connection may have been closed at the other end: try once more on a new one.
  q.on('error', (e) => (again && q.reusedSocket && e.code === 'ECONNRESET' ? gpuPost(url, headers, body, false, onPart).then(ok, fail) : fail(e)))
  q.end(body)
})
const speechAuth = (call) => (call.speech?.key ? { Authorization: `Bearer ${call.speech.key}` } : {})
const speak = async (text, call, onPart) => {
  const lang = indianLang(text)
  if (call.tts?.provider === 'local' && call.speech) {
    const voice = call.voice?.provider === 'modal' ? call.voice.voice_id : call.tts.voice_sample
    const r = await gpuPost(`${speechUrl(call)}/tts${onPart ? '-live' : call.hd ? '-hd' : ''}`, { 'Content-Type': 'application/json', ...speechAuth(call) }, JSON.stringify({ text, lang: lang || 'en', voice: voice || null }), true, onPart).catch((e) => ({ ok: false, statusText: e.message }))
    if (!r.ok && r.statusText === 'interrupted') return null
    if (!r.ok) { console.error('Modal voice:', r.status || '', r.statusText); return null }
    return r.body
  }
  if (call.tts?.provider === 'local') {
    const r = await fetch(`${LOCAL_AI}/tts`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, lang: lang || 'en', voice: call.tts.voice_sample || null }) }).catch((e) => ({ ok: false, statusText: e.message }))
    if (!r.ok) { console.error('local voice:', r.status || '', r.statusText); return null }
    return Buffer.from(await r.arrayBuffer())
  }
  if (lang) {
    if (!call.sarvam_key) { console.error(`no Sarvam key: cannot speak ${lang}. Add it in Peers AI Settings > Calling.`); return null }
    const r = await fetch('https://api.sarvam.ai/text-to-speech', {
      method: 'POST', headers: { 'api-subscription-key': call.sarvam_key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: text.slice(0, 2500), language_code: lang, model: 'bulbul:v4-flash', ...(SARVAM_VOICE[lang] ? { speaker: SARVAM_VOICE[lang] } : {}), speech_sample_rate: 8000, output_audio_codec: 'mulaw' }),
    })
    if (!r.ok) { console.error('Sarvam voice:', r.status, (await r.text()).slice(0, 200)); return null }
    let a = Buffer.from((await r.json()).audios?.[0] || '', 'base64')
    if (a.subarray(0, 4).toString() === 'RIFF') { const i = a.indexOf('data', 12); if (i > 0) a = a.subarray(i + 8) } // keep only the sound
    return a
  }
  const voice = call.tts?.voice || 'aura-2-thalia-en'
  const r = await fetch(`https://api.deepgram.com/v1/speak?model=${voice}&encoding=mulaw&sample_rate=8000&container=none`, {
    method: 'POST', headers: { Authorization: `Token ${call.tts.key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ text }),
  })
  if (!r.ok) { console.error('Deepgram voice:', r.status); return null }
  return Buffer.from(await r.arrayBuffer())
}

// Free listening on this PC: detects when the caller starts and stops talking, then Whisper writes down the sentence.
const localListener = ({ call, hint, pauseMs, onStart, onText, onNothing = () => {}, agentTalking = () => false }) => {
  let parts = [], pre = [], speechMs = 0, silenceMs = 0, active = false, noise = 0.005, busyMs = 0
  const level = (b) => { let s = 0; for (let i = 0; i < b.length; i++) { const v = MU[b[i]] / 32768; s += v * v } return Math.sqrt(s / Math.max(1, b.length)) }
  const finish = async () => {
    const audio = Buffer.concat(parts); parts = []; active = false
    if (speechMs < 250) return onNothing()
    const r = call.speech
      ? await gpuPost(`${speechUrl(call)}/stt${call.listen || hint ? `?lang=${call.listen || hint}` : ''}`, speechAuth(call), audio).then((x) => JSON.parse(x.body)).catch((e) => ({ error: e.message }))
      : await fetch(`${LOCAL_AI}/stt${hint ? `?lang=${hint}` : ''}`, { method: 'POST', body: audio }).then((x) => x.json()).catch((e) => ({ error: e.message }))
    if (r.error) { console.error('local listening:', r.error); return onNothing() }
    if (process.env.VOICE_DEBUG) console.log(`heard (${r.lang}, ${r.ms} ms):`, r.text)
    if (r.text) onText(r.text, r.lang); else onNothing()
  }
  return {
    readyState: WebSocket.OPEN,
    close() { this.readyState = 3 },
    send(b) {
      const ms = b.length / 8, e = level(b), loud = e > Math.max(0.012, noise * 3)
      if (!active) {
        if (!loud) noise = noise * 0.95 + e * 0.05 // learn the background level from quiet moments only
        // With Modal: while the agent talks, only about half a second of real talking interrupts it, not a cough, a "hmm" or line noise.
        const firm = call.speech && agentTalking()
        pre.push(b); while (pre.length > (call.speech ? 50 : 15)) pre.shift()
        busyMs = loud ? busyMs + ms : firm ? Math.max(0, busyMs - ms / 2) : 0
        if (busyMs >= (firm ? 500 : 200)) { active = true; parts = [...pre]; speechMs = busyMs; silenceMs = 0; onStart() }
        return
      }
      parts.push(b)
      if (loud) { speechMs += ms; silenceMs = 0 } else silenceMs += ms
      if (silenceMs >= pauseMs + 200 || speechMs > 15000) finish()
    },
  }
}

const readBody = (req) => new Promise((ok) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => ok(Object.fromEntries(new URLSearchParams(b)))) })

// 1. Provider asks what to do when the call is answered: stream the audio to us.
// Web pages that may use this PC's Phone Helper: the live Peers AI site and this PC's own app. Any other website is refused,
// so a random page open in the browser cannot dial from this phone.
const PAGES = ['https://ai.leads.peersglobal.com', 'http://127.0.0.1:5181', 'http://localhost:5181']
const pageOk = (origin) => !origin || PAGES.includes(origin)

const server = http.createServer(async (req, res) => {
  const [, kind, provider, uid] = req.url.split('?')[0].split('/')
  const origin = req.headers.origin
  if (!pageOk(origin)) { res.writeHead(403); res.end(''); return }
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
    res.setHeader('Access-Control-Allow-Private-Network', 'true') // Chrome asks this before a website may talk to this PC
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'Access-Control-Allow-Methods': 'POST, GET', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' })
    res.end()
    return
  }
  const host = req.headers['x-forwarded-host'] || req.headers.host
  if (kind === 'phonelink') {
    // Dial or hang up on this PC's Phone Link. Only for requests from this PC.
    // Only this PC may dial: requests that came in through the public web address (Cloudflare) are refused.
    const viaInternet = req.headers['cf-connecting-ip'] || req.headers['cf-ray'] || req.headers['x-forwarded-for']
    const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) && !viaInternet
    if (!local || process.platform !== 'win32' || req.method !== 'POST') { res.writeHead(403); res.end(''); return }
    const q = new URL(req.url, 'http://x').searchParams
    const action = provider // /phonelink/{dial|hangup|state}
    if (action === 'check' || action === 'fix') { // setup checklist on the Phone Link page
      const a = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', fileURLToPath(new URL('./setup-check.ps1', import.meta.url))]
      if (action === 'fix') a.push('-Fix')
      execFile('powershell', a, { timeout: 60000 }, (err, out) => { res.writeHead(err ? 500 : 200, { 'Content-Type': 'application/json' }); res.end(err ? JSON.stringify({ error: err.message }) : out.trim()) })
      return
    }
    if (!['dial', 'hangup', 'state'].includes(action)) { res.writeHead(404); res.end(''); return }
    const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', fileURLToPath(new URL('./phonelink.ps1', import.meta.url)), action]
    if (action === 'dial') args.push(String(q.get('number') || '').replace(/[^0-9+]/g, ''))
    execFile('powershell', args, { timeout: 75000 }, (err, out) => { res.writeHead(err ? 500 : 200, { 'Content-Type': 'text/plain' }); res.end(err ? String(err.message) : out.trim()) })
    return
  }
  if (kind === 'relay') {
    // The API on this PC asks Maya's brain on Modal through here, to reuse an open connection. Only from this PC, only to Modal.
    const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) && !(req.headers['cf-connecting-ip'] || req.headers['cf-ray'] || req.headers['x-forwarded-for'])
    const path = req.url.slice(`/relay/${provider}`.length)
    if (!local || req.method !== 'POST' || !/^[a-z0-9-]+\.[a-z0-9-]+\.modal\.direct$/.test(provider || '') || path !== '/v1/chat/completions') { res.writeHead(403); res.end(''); return }
    const parts = []
    for await (const d of req) parts.push(d)
    const r = await gpuPost(`https://${provider}${path}`, { 'Content-Type': 'application/json', Authorization: req.headers.authorization || '' }, Buffer.concat(parts)).catch((e) => ({ status: 502, body: Buffer.from(JSON.stringify({ error: e.message })) }))
    res.writeHead(r.status, { 'Content-Type': 'application/json' }); res.end(r.body)
    return
  }
  if (kind === 'answer') {
    const form = await readBody(req)
    const id = uid || 'inbound'
    res.writeHead(200, { 'Content-Type': 'text/xml' })
    res.end(`<?xml version="1.0" encoding="UTF-8"?><Response><Connect><Stream url="wss://${host}/stream/${provider}/${id}"><Parameter name="to" value="${form.To || ''}"/><Parameter name="from" value="${form.From || ''}"/></Stream></Connect></Response>`)
    return
  }
  if (kind === 'status') {
    const form = await readBody(req)
    const st = form.CallStatus || form.Event || ''
    if (['busy', 'no-answer', 'failed', 'canceled'].includes(st) && provider) await api(`/voice/${provider}/end`, { reason: st === 'busy' ? 'busy' : st === 'failed' ? 'dial_failed' : 'no_answer' }).catch(() => {})
    res.end('ok')
    return
  }
  res.writeHead(kind === 'health' ? 200 : 404); res.end(kind === 'health' ? 'ok' : '')
})

// 2. Live audio both ways.
const wss = new WebSocketServer({ server, path: undefined, verifyClient: ({ origin }) => pageOk(origin) })
wss.on('connection', (tw, req) => {
  const [, , , uidFromUrl] = req.url.split('/')
  let streamSid = null, call = null, dg = null, buffer = '', timer = null, speaking = false, busy = false, waitHello = false, endReason = 'user_hangup'
  // Phone Link calls: the agent's voice is played on this PC straight into the virtual cable (never the speakers).
  let spare = null, noCutUntil = 0 // Modal calls keep a second player ready, so an interruption does not cost a second of silence
  let player = null, localOut = false, speakTimer = null, sayId = 0, speakUntil = 0
  const rec = recorder()
  const newPlayer = () => {
    const p = spawn(process.env.PYTHON || 'python', [fileURLToPath(new URL('./pl_play.py', import.meta.url)), ...(call?.hd ? ['hd'] : [])], { stdio: ['pipe', 'ignore', 'pipe'] })
    p.stderr.on('data', (d) => console.error('player:', String(d).trim()))
    p.on('error', (e) => console.error('player:', e.message))
    p.stdin.on('error', () => {})
    return p
  }
  const startPlayer = () => { player = spare || newPlayer(); spare = call?.speech ? newPlayer() : null }
  // Modal calls: the sentences being said, so they can be finished when the interruption was only a noise.
  let saying = [], unsaid = ''
  const stopSpeaking = () => {
    unsaid = call?.speech ? saying.filter((x) => !x.end || x.end > Date.now() + 300).map((x) => x.text).join(' ') : ''
    rec.cut(); sayId++; speakUntil = 0
    if (localOut) { clearTimeout(speakTimer); player?.kill(); startPlayer() } else tw.send(JSON.stringify({ event: 'clear', streamSid }))
    speaking = false
  }

  const say = async (text) => {
    if (!text || !call) return
    text = text.replace(/`?NO_RESPONSE_NEEDED`?/g, '').trim() // the agent chose to stay quiet (caller asked to wait)
    if (!text) return
    speaking = true
    if (call.tts?.provider === 'local' && localOut) { // free voice: speak sentence by sentence so the first one starts sooner
      const id = ++sayId
      const list = text.split(/(?<=[.!?।?])\s+/).filter(Boolean)
      saying = list.map((t) => ({ text: t, end: 0 })); unsaid = ''
      for (const [n, part] of list.entries()) {
        const play = (a) => {
          rec.agent(a); player?.stdin.write(a); speaking = true
          clearTimeout(speakTimer); speakUntil = Math.max(speakUntil, Date.now()) + a.length / (call.hd ? 32 : 8)
          speakTimer = setTimeout(() => { speaking = false }, speakUntil - Date.now() + 300)
        }
        let half = Buffer.alloc(0) // HD calls: play each piece as it comes; a sample is 2 bytes, so an odd byte waits for the next piece
        const a = await speak(part, call, call.hd ? (d) => {
          if (id !== sayId) return false
          const b = Buffer.concat([half, d]), even = b.length & ~1
          half = Buffer.from(b.subarray(even)); if (even) play(Buffer.from(b.subarray(0, even)))
        } : undefined)
        if (id !== sayId) return // interrupted
        if (!a) continue
        if (!call.hd) play(a)
        saying[n].end = speakUntil
      }
      return
    }
    const audio = await speak(text, call)
    if (!audio) { speaking = false; return }
    rec.agent(audio)
    if (localOut) {
      player?.stdin.write(audio)
      clearTimeout(speakTimer); speakTimer = setTimeout(() => { speaking = false }, audio.length / 8 + 300)
      return
    }
    for (let i = 0; i < audio.length; i += 160) tw.send(JSON.stringify({ event: 'media', streamSid, media: { payload: audio.subarray(i, i + 160).toString('base64') } }))
    tw.send(JSON.stringify({ event: 'mark', streamSid, mark: { name: 'said' } }))
  }

  const answer = async () => {
    if (call.speech && busy) return // still answering: what was just said is kept and answered next
    const text = buffer.trim(); buffer = ''
    if (!text || busy) return
    busy = true
    try {
      const r = await api(`/voice/${call.uid}/turn`, { text })
      call.listen = r.listen || null
      await say(r.reply)
      if (r.end) setTimeout(() => tw.close(), call.speech && localOut ? Math.max(1500, speakUntil - Date.now() + 1000) : 4000) // Modal calls: let the goodbye finish
    } catch (e) { console.error(e.message) } finally { busy = false; if (call?.speech && buffer.trim()) { clearTimeout(timer); timer = setTimeout(answer, 0) } }
  }

  tw.on('message', async (raw) => {
    const m = JSON.parse(raw)
    if (m.event === 'start') {
      streamSid = m.start.streamSid
      const p = m.start.customParameters || {}
      waitHello = p.wait_hello === '1' // we dialled out: greet once the person answers and speaks
      localOut = p.local_out === '1'
      call = await api('/voice/start', { uid: uidFromUrl !== 'inbound' ? uidFromUrl : null, to: p.to, from: p.from, provider_call_id: m.start.callSid }).catch((e) => { console.error(e.message); tw.close(); return null })
      if (!call) return
      // Her voice from Modal goes to the phone in HD: Phone Link and the phone take 16 kHz.
      if (localOut && call.speech) { call.hd = true; rec.hd() }
      if (localOut) startPlayer()
      api(`/voice/${call.uid}/warm`).catch(() => {}) // get the agent's model ready while the phone rings
      const lang = call.language || 'en-IN'
      // 'multi' = follow the caller: English/Hindi (mixed) plus a Gujarati listener; each sentence keeps the clearer result.
      const langs = lang === 'multi' ? ['multi', 'gu'] : [lang.startsWith('en') ? 'en' : lang.slice(0, 2)]
      const heardBy = {}
      let commitTimer = null
      const commit = () => {
        const best = Object.values(heardBy).sort((a, b) => b.conf - a.conf)[0]
        for (const k in heardBy) delete heardBy[k]
        if (!best?.text) return
        if (process.env.VOICE_DEBUG) console.log(`chosen (${best.lang}, ${best.conf.toFixed(2)}):`, best.text)
        if (waitHello && call.speech && /^[\W_]*((beep|ring|tring|ding|boop|music|you)[\W_]*)+$/i.test(best.text)) return // the ringing tone is not a person
        if (waitHello) { if (call.speech) noCutUntil = Date.now() + 4000; waitHello = false; buffer = ''; say(call.welcome); return }
        buffer += ' ' + best.text; clearTimeout(timer); timer = setTimeout(answer, 0)
      }
      if (call.stt?.provider === 'local') {
        dg = [localListener({ call,
          hint: lang === 'multi' ? null : lang.slice(0, 2), pauseMs: call.pause_ms || 500,
          agentTalking: () => speaking,
          onNothing: () => { if (unsaid && !speaking && !busy && !buffer.trim()) { const t = unsaid; unsaid = ''; say(t) } }, // it was only a noise: finish the sentence
          onStart: () => { if (Date.now() < noCutUntil) return; if (speaking && call.settings?.call?.interruptible !== false) stopSpeaking() },
          onText: (text, code) => { tw.send(JSON.stringify({ event: 'heard', streamSid })); heardBy.local = { lang: code, text, conf: 1 }; commit() },
        })]
        if (!waitHello) say(call.welcome)
      } else dg = langs.map((code, i) => {
        const ws = new WebSocket(`wss://api.deepgram.com/v1/listen?model=nova-3&encoding=mulaw&sample_rate=8000&language=${code}&interim_results=true&endpointing=${call.pause_ms || 500}&smart_format=true`, { headers: { Authorization: `Token ${call.stt.key}` } })
        ws.on('message', (d) => {
          const t = JSON.parse(d)
          const alt = t.channel?.alternatives?.[0]
          const said = alt?.transcript
          if (process.env.VOICE_DEBUG && said) console.log(`${code} ${t.is_final ? 'final' : 'partial'}:`, said, alt.confidence?.toFixed?.(2))
          if (!said) return
          if (speaking && call.settings?.call?.interruptible !== false) stopSpeaking()
          if (!t.is_final) return
          tw.send(JSON.stringify({ event: 'heard', streamSid })) // tells the Phone Link page the person answered
          const h = heardBy[code] || (heardBy[code] = { lang: code, text: '', confs: [] })
          h.text = (h.text + ' ' + said).trim(); h.confs.push(alt.confidence || 0); h.conf = h.confs.reduce((a, b) => a + b, 0) / h.confs.length
          clearTimeout(commitTimer); commitTimer = setTimeout(commit, t.speech_final ? (langs.length > 1 ? 400 : 0) : 900)
        })
        if (i === 0) ws.on('open', () => { if (!waitHello) say(call.welcome) })
        ws.on('unexpected-response', (_q, res) => console.error(`speech-to-text (${code}) refused: ${res.statusCode} ${res.headers['dg-error'] || ''}`))
        ws.on('error', (e) => console.error(`speech-to-text (${code}) error:`, e.message))
        ws.on('close', (c) => c !== 1000 && console.error(`speech-to-text (${code}) closed:`, c))
        return ws
      })
    } else if (m.event === 'media' && dg?.some((w) => w.readyState === WebSocket.OPEN)) {
      const b = Buffer.from(m.media.payload, 'base64')
      rec.caller(b)
      for (const w of dg) if (w.readyState === WebSocket.OPEN) w.send(b)
    } else if (m.event === 'mark') {
      speaking = false
    } else if (m.event === 'stop') {
      if (['no_answer', 'max_duration', 'error', 'user_hangup'].includes(m.reason)) endReason = m.reason
      tw.close()
    }
  })
  tw.on('close', () => {
    dg?.forEach((w) => w.close())
    clearTimeout(speakTimer); player?.kill(); spare?.kill()
    if (!call) return
    const wav = rec.wav()
    const upload = wav
      ? fetch(`${API}/voice/${call.uid}/recording`, { method: 'POST', headers: { 'Content-Type': 'audio/wav', Accept: 'application/json', 'X-Voice-Secret': SECRET }, body: wav })
        .then((r) => !r.ok && console.error('recording upload:', r.status)).catch((e) => console.error('recording upload:', e.message))
      : Promise.resolve()
    upload.finally(() => api(`/voice/${call.uid}/end`, { reason: endReason }).catch(() => {}))
  })
})

server.listen(PORT, '127.0.0.1', () => console.log(`Peers AI voice service on http://127.0.0.1:${PORT} (put a public https address in front of it)`))

// Every Phone Link call is moved to this PC by default. The helper that does it runs as long as this service does, however the service was started.
// (It closes by itself when another one is already running; then this looks again every 30 s.)
let watcher = null
const keepWatching = () => {
  watcher = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', fileURLToPath(new URL('./phonelink.ps1', import.meta.url)), 'watch'], { stdio: 'ignore', windowsHide: true })
  watcher.on('error', (e) => console.error('transfer helper:', e.message))
  watcher.on('exit', () => setTimeout(keepWatching, 30000))
}
if (process.platform === 'win32' && PORT === 8812) { keepWatching(); process.on('exit', () => watcher?.kill()) }
