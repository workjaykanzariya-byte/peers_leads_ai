// Recorder: drives the demo app in Chrome, captures frames via CDP screencast, builds an MP4 per clip.
import { chromium, creds } from './pw.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync, execSync } from 'node:child_process'

export const FFMPEG = 'C:/Users/123/AppData/Local/Programs/Python/Python312/Lib/site-packages/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v9.0.2.exe'
export const BASE = 'http://127.0.0.1:5181'
const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1'))
const overlay = fs.readFileSync(path.join(HERE, 'overlay.js'), 'utf8')
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export async function open({ initScripts = [] } = {}) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--hide-scrollbars', '--force-color-profile=srgb'] })
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })
  await ctx.addInitScript((t) => { localStorage.setItem('pl_token', t) }, creds.token)
  await ctx.addInitScript(overlay)
  for (const s of initScripts) await ctx.addInitScript(s)
  const page = await ctx.newPage()
  return { browser, ctx, page }
}

/** Shell into the demo database (never the real one). */
export function tinker(php) {
  const f = path.join(HERE, '_t.php').replace(/\\/g, '/')
  fs.writeFileSync(f, "<?php\nif (DB::connection()->getDatabaseName() !== 'peers_leads_demo') { echo 'wrong db'; return; }\n" + php)
  return execSync(`php artisan tinker --execute="require '${f}';"`, { cwd: 'D:/Office Work/Peers Leads/backend', env: { ...process.env, DB_DATABASE: 'peers_leads_demo' }, encoding: 'utf8' })
}

export class Clip {
  constructor(page, name) { this.page = page; this.name = name; this.dir = path.join(HERE, 'frames', name); this.frames = []; this.cur = { x: 960, y: 640 } }
  async start() {
    fs.rmSync(this.dir, { recursive: true, force: true }); fs.mkdirSync(this.dir, { recursive: true })
    this.cdp = await this.page.context().newCDPSession(this.page)
    this.cdp.on('Page.screencastFrame', async (f) => {
      if (this.stopped) return
      const file = path.join(this.dir, `${String(this.frames.length).padStart(6, '0')}.jpg`)
      fs.writeFileSync(file, Buffer.from(f.data, 'base64'))
      this.frames.push({ file, t: f.metadata.timestamp })
      this.cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
    })
    await this.cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 })
    this.t0 = Date.now() / 1000
  }
  async stop() {
    await sleep(300)
    const end = Date.now() / 1000
    this.stopped = true
    await this.cdp.send('Page.stopScreencast')
    await this.cdp.detach().catch(() => {})
    const list = []
    for (let i = 0; i < this.frames.length; i++) {
      const d = (i + 1 < this.frames.length ? this.frames[i + 1].t : end) - this.frames[i].t
      list.push(`file '${this.frames[i].file.replace(/\\/g, '/')}'`, `duration ${Math.max(0.001, d).toFixed(4)}`)
    }
    list.push(`file '${this.frames.at(-1).file.replace(/\\/g, '/')}'`)
    const lf = path.join(this.dir, 'list.txt'); fs.writeFileSync(lf, list.join('\n'))
    const out = path.join(HERE, 'clips', `${this.name}.mp4`); fs.mkdirSync(path.dirname(out), { recursive: true })
    execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', lf, '-vf', 'fps=30,scale=1920:1080:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-movflags', '+faststart', out])
    fs.rmSync(this.dir, { recursive: true, force: true })
    return out
  }

  // ---------- helpers ----------
  ev(fn, ...a) { return this.page.evaluate(fn, ...a) }
  async rect(sel) {
    const loc = typeof sel === 'string' ? this.page.locator(sel).first() : sel
    await loc.waitFor({ state: 'visible', timeout: 15000 })
    await loc.scrollIntoViewIfNeeded().catch(() => {})
    const b = await loc.boundingBox()
    return { x: b.x, y: b.y, w: b.width, h: b.height }
  }
  async caption(chip, title, text, hold = 0) { await this.ev(([a, b, c]) => window.__demo.caption(a, b, c), [chip, title, text]); if (hold) await sleep(hold) }
  async hideCaption(wait = 500) { await this.ev(() => window.__demo.hideCaption()); await sleep(wait) }
  async ring(sel, tag, pad = 8) { const r = sel ? await this.rect(sel) : null; await this.ev(([r, p, t]) => window.__demo.ring(r, p, t), [r, pad, tag || null]); await sleep(700) }
  async unring() { await this.ev(() => window.__demo.ring(null)); await sleep(400) }
  async moveTo(sel, { dx = 0.5, dy = 0.5 } = {}) {
    const r = await this.rect(sel)
    const x = r.x + r.w * dx, y = r.y + r.h * dy
    await this.ev(([x, y]) => window.__demo.cursor(x, y), [x, y]); await sleep(800)
    this.cur = { x, y }; return { x, y }
  }
  async click(sel, opts = {}) {
    const { x, y } = await this.moveTo(sel, opts)
    await this.ev(([x, y]) => window.__demo.ripple(x, y), [x, y])
    await this.page.mouse.click(x, y); await sleep(opts.after ?? 700)
  }
  async type(sel, text, delay = 55) { await this.click(sel, { after: 250 }); await this.page.keyboard.press('Control+A'); await this.page.keyboard.type(text, { delay }); await sleep(400) }
  async hideCursor() { await this.ev(() => window.__demo.cursor(-100, -100, false)) }
  async zoom(sel, s = 1.5) { const r = sel ? await this.rect(sel) : null; await this.ev(([r, s]) => window.__demo.zoom(r, s), [r, s]); await sleep(1100) }
  async card(html, hold = 3000) { await this.ev((h) => window.__demo.card(h), html); await sleep(hold) }
  async uncard(wait = 800) { await this.ev(() => window.__demo.card(null)); await sleep(wait) }
  async go(url, wait = 2200) { await this.page.goto(BASE + url); await this.page.waitForLoadState('networkidle').catch(() => {}); await sleep(wait) }
  async scroll(dy, steps = 12, sel) {
    if (sel) { const r = await this.rect(sel); await this.page.mouse.move(r.x + r.w / 2, r.y + r.h / 2) } else await this.page.mouse.move(this.cur.x, this.cur.y)
    for (let i = 0; i < steps; i++) { await this.page.mouse.wheel(0, dy / steps); await sleep(35) }
    await sleep(600)
  }
}

export function concat(files, out) {
  const lf = path.join(HERE, 'clips', 'concat.txt')
  fs.writeFileSync(lf, files.map((f) => `file '${f.replace(/\\/g, '/')}'`).join('\n'))
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', lf, '-c', 'copy', '-movflags', '+faststart', out])
  return out
}
