// Peers AI voice service: connects a real phone call to an agent.
// Phone provider (Twilio media stream) -> Deepgram speech-to-text -> Peers AI agent -> Deepgram Aura voice -> caller.
// Start: npm install, then node server.js. Needs a public https/wss address (server or tunnel), set as
// "Voice service address" in Peers AI Settings > Calling. Keys live in Peers AI Settings, not here.
import http from 'node:http'
import { WebSocketServer, WebSocket } from 'ws'
import fs from 'node:fs'
import { execFile, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// Read VOICE_SECRET and the API address from the backend .env (no secrets in this file).
const env = Object.fromEntries(fs.readFileSync(new URL('../backend/.env', import.meta.url), 'utf8')
  .split(/\r?\n/).filter((l) => l && !l.startsWith('#') && l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^"|"$/g, '')]))
const API = process.env.PAI_API || 'http://127.0.0.1:8811/api'
const SECRET = env.VOICE_SECRET || ''
const PORT = Number(process.env.VOICE_PORT || 8812)

const api = async (path, body) => {
  const r = await fetch(`${API}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Voice-Secret': SECRET }, body: JSON.stringify(body || {}) })
  if (!r.ok) throw new Error(`${path}: ${r.status}`)
  return r.json()
}

// Call recording: both sides as 8 kHz mu-law, mixed into one WAV at the end.
const MU = (() => { const t = new Int16Array(256); for (let i = 0; i < 256; i++) { const u = ~i & 0xff, e = (u >> 4) & 7, m = u & 15; const v = (((m << 3) + 0x84) << e) - 0x84; t[i] = u & 0x80 ? -v : v } return t })()
const recorder = () => {
  const caller = [], agent = [] // agent: [{ at: sample, audio: Buffer }]
  let heard = 0, agentEnd = 0
  return {
    caller(buf) { caller.push(buf); heard += buf.length },
    agent(buf) { const at = Math.max(heard, agentEnd); agent.push({ at, audio: buf }); agentEnd = at + buf.length },
    cut() { // the agent was interrupted: drop what was not played yet
      for (const a of agent) if (a.at + a.audio.length > heard) a.audio = a.audio.subarray(0, Math.max(0, heard - a.at))
      agentEnd = Math.min(agentEnd, heard)
    },
    wav() {
      const n = Math.max(heard, agentEnd)
      if (n < 8000) return null
      const mix = new Int32Array(n)
      let o = 0
      for (const b of caller) { for (let i = 0; i < b.length; i++) mix[o + i] += MU[b[i]]; o += b.length }
      for (const a of agent) for (let i = 0; i < a.audio.length; i++) mix[a.at + i] += MU[a.audio[i]]
      const out = Buffer.alloc(44 + n * 2)
      out.write('RIFF', 0); out.writeUInt32LE(36 + n * 2, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22)
      out.writeUInt32LE(8000, 24); out.writeUInt32LE(16000, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 2, 40)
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
const speak = async (text, call) => {
  const lang = indianLang(text)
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
const localListener = ({ hint, pauseMs, onStart, onText }) => {
  let parts = [], pre = [], speechMs = 0, silenceMs = 0, active = false, noise = 0.005, busyMs = 0
  const level = (b) => { let s = 0; for (let i = 0; i < b.length; i++) { const v = MU[b[i]] / 32768; s += v * v } return Math.sqrt(s / Math.max(1, b.length)) }
  const finish = async () => {
    const audio = Buffer.concat(parts); parts = []; active = false
    if (speechMs < 250) return
    const r = await fetch(`${LOCAL_AI}/stt${hint ? `?lang=${hint}` : ''}`, { method: 'POST', body: audio }).then((x) => x.json()).catch((e) => ({ error: e.message }))
    if (r.error) return console.error('local listening:', r.error)
    if (process.env.VOICE_DEBUG) console.log(`heard (${r.lang}, ${r.ms} ms):`, r.text)
    if (r.text) onText(r.text, r.lang)
  }
  return {
    readyState: WebSocket.OPEN,
    close() { this.readyState = 3 },
    send(b) {
      const ms = b.length / 8, e = level(b), loud = e > Math.max(0.012, noise * 3)
      if (!active) {
        if (!loud) noise = noise * 0.95 + e * 0.05 // learn the background level from quiet moments only
        pre.push(b); while (pre.length > 15) pre.shift()
        busyMs = loud ? busyMs + ms : 0
        if (busyMs >= 200) { active = true; parts = [...pre]; speechMs = busyMs; silenceMs = 0; onStart() }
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
const server = http.createServer(async (req, res) => {
  const [, kind, provider, uid] = req.url.split('?')[0].split('/')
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
    execFile('powershell', args, { timeout: 30000 }, (err, out) => { res.writeHead(err ? 500 : 200, { 'Content-Type': 'text/plain' }); res.end(err ? String(err.message) : out.trim()) })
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
const wss = new WebSocketServer({ server, path: undefined })
wss.on('connection', (tw, req) => {
  const [, , , uidFromUrl] = req.url.split('/')
  let streamSid = null, call = null, dg = null, buffer = '', timer = null, speaking = false, busy = false, waitHello = false, endReason = 'user_hangup'
  // Phone Link calls: the agent's voice is played on this PC straight into the virtual cable (never the speakers).
  let player = null, localOut = false, speakTimer = null, sayId = 0, speakUntil = 0
  const rec = recorder()
  const startPlayer = () => {
    player = spawn(process.env.PYTHON || 'python', [fileURLToPath(new URL('./pl_play.py', import.meta.url))], { stdio: ['pipe', 'ignore', 'pipe'] })
    player.stderr.on('data', (d) => console.error('player:', String(d).trim()))
    player.on('error', (e) => console.error('player:', e.message))
    player.stdin.on('error', () => {})
  }
  const stopSpeaking = () => {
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
      for (const part of text.split(/(?<=[.!?।?])\s+/).filter(Boolean)) {
        const a = await speak(part, call)
        if (id !== sayId) return // interrupted
        if (!a) continue
        rec.agent(a); player?.stdin.write(a)
        clearTimeout(speakTimer); speakUntil = Math.max(speakUntil, Date.now()) + a.length / 8
        speakTimer = setTimeout(() => { speaking = false }, speakUntil - Date.now() + 300)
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
    const text = buffer.trim(); buffer = ''
    if (!text || busy) return
    busy = true
    try {
      const r = await api(`/voice/${call.uid}/turn`, { text })
      await say(r.reply)
      if (r.end) setTimeout(() => tw.close(), 4000)
    } catch (e) { console.error(e.message) } finally { busy = false }
  }

  tw.on('message', async (raw) => {
    const m = JSON.parse(raw)
    if (m.event === 'start') {
      streamSid = m.start.streamSid
      const p = m.start.customParameters || {}
      waitHello = p.wait_hello === '1' // we dialled out: greet once the person answers and speaks
      localOut = p.local_out === '1'
      if (localOut) startPlayer()
      call = await api('/voice/start', { uid: uidFromUrl !== 'inbound' ? uidFromUrl : null, to: p.to, from: p.from, provider_call_id: m.start.callSid }).catch((e) => { console.error(e.message); tw.close(); return null })
      if (!call) return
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
        if (waitHello) { waitHello = false; buffer = ''; say(call.welcome); return }
        buffer += ' ' + best.text; clearTimeout(timer); timer = setTimeout(answer, 0)
      }
      if (call.stt?.provider === 'local') {
        dg = [localListener({
          hint: lang === 'multi' ? null : lang.slice(0, 2), pauseMs: call.pause_ms || 500,
          onStart: () => { if (speaking && call.settings?.call?.interruptible !== false) stopSpeaking() },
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
    clearTimeout(speakTimer); player?.kill()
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
