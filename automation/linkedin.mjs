// Peers Leads browser driver (Live mode only).
//
// Usage:  node linkedin.mjs <command>            (JSON payload on stdin)
//         node linkedin.mjs login <base64-json>  (opens a visible window to sign in)
//
// Commands: login, check, visit, follow, like, invite, message, inmail, withdraw, poll, search, connections
// The last line printed to stdout is always one JSON object: {"ok": true|false, ...}
//
// Each LinkedIn account uses its own saved Chrome profile (payload.session_dir).
// The person signs in to LinkedIn themselves in the login window: this script never
// receives, types or stores a password. It only runs when the account driver is
// "browser" and Live mode is on in Peers Leads (checked by the Laravel backend).
//
// LinkedIn changes its page markup often. Selectors below use visible text and ARIA
// labels where possible; if an action starts failing, update the selector here.

import { chromium } from 'playwright-core'
import fs from 'node:fs'
import { startRemoteView } from './remote-view.mjs'

const command = process.argv[2]
const out = (obj) => { process.stdout.write('\n' + JSON.stringify(obj) + '\n') }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const human = (min = 800, max = 2200) => sleep(min + Math.random() * (max - min))

async function readPayload() {
  if (command === 'login' && process.argv[3]) return JSON.parse(Buffer.from(process.argv[3], 'base64').toString('utf8'))
  if (process.stdin.isTTY) return {}
  let data = ''
  for await (const chunk of process.stdin) data += chunk
  return data.trim() ? JSON.parse(data) : {}
}

async function launch(p) {
  if (!p.session_dir) throw new Error('session_dir missing')
  fs.mkdirSync(p.session_dir, { recursive: true })
  const opts = {
    headless: p.headless !== false,
    viewport: { width: 1366, height: 860 },
    locale: 'en-US',
    args: ['--disable-blink-features=AutomationControlled'],
  }
  // Small Linux server (1 GB): keep Chrome light.
  if (process.platform === 'linux') opts.args.push('--disable-dev-shm-usage', '--disable-gpu', '--renderer-process-limit=2', '--disable-extensions', '--no-first-run')
  try {
    return await chromium.launchPersistentContext(p.session_dir, { ...opts, channel: 'chrome' })
  } catch (e) {
    // Fall back to Microsoft Edge, which every Windows PC has.
    return await chromium.launchPersistentContext(p.session_dir, { ...opts, channel: 'msedge' })
  }
}

const isLoggedOut = (url) => /\/(login|checkpoint|authwall|uas\/login)/.test(url)

async function open(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await human(1500, 3500)
  if (isLoggedOut(page.url())) throw new Error('signed_out: sign in again from Peers Leads (LinkedIn accounts → Connection)')
}

async function clickFirst(page, locators, timeout = 4000) {
  for (const l of locators) {
    const loc = l.first()
    try {
      await loc.waitFor({ state: 'visible', timeout })
      await loc.scrollIntoViewIfNeeded()
      await human(300, 900)
      await loc.click()
      return true
    } catch { /* try next */ }
  }
  return false
}

// Opens the profile's "More" menu when a button is hidden there.
async function viaMoreMenu(page, name) {
  const main = page.locator('main')
  const direct = main.getByRole('button', { name, exact: false })
  if (await clickFirst(page, [direct], 2500)) return true
  const opened = await clickFirst(page, [main.getByRole('button', { name: /^More( actions)?$/i }), main.locator('button[aria-label*="More actions"]')], 3000)
  if (!opened) return false
  return clickFirst(page, [page.getByRole('menuitem', { name }), page.locator('[role="menu"] div[role="button"]', { hasText: name }), page.locator('.artdeco-dropdown__content').getByText(name)], 3000)
}

async function typeSlowly(locator, text) {
  await locator.click()
  for (const ch of text) {
    await locator.page().keyboard.type(ch)
    await sleep(20 + Math.random() * 60)
  }
}

// The profile owner's name (from the page title "Name | LinkedIn").
async function profileName(page) {
  const h1 = await page.locator('main h1').first().textContent({ timeout: 3000 }).catch(() => null)
  if (h1 && h1.trim()) return h1.trim()
  const t = (await page.title()).replace(/^\(\d+\)\s*/, '').split('|')[0].trim()
  return t || null
}

// Elements in the profile's top card: visible, not in the inert sticky header, near the top.
async function topCardIndex(page, selector) {
  const all = page.locator(`main ${selector}`)
  const idx = await all.evaluateAll((els) => els.findIndex((e) => {
    const r = e.getBoundingClientRect()
    return r.width > 0 && r.height > 0 && !e.closest('[inert]') && r.top > 60 && r.top < 900
  })).catch(() => -1)
  return [all, idx]
}
async function topCard(page, selector) { const [, i] = await topCardIndex(page, selector); return i >= 0 }
async function clickTopCard(page, selector) {
  const [all, i] = await topCardIndex(page, selector)
  if (i < 0) return false
  await human(300, 900)
  try {
    await all.nth(i).click({ timeout: 8000 })
  } catch {
    // Usually a leftover dialog in the way: close it and try once more.
    await closeDialogs(page)
    await all.nth(i).click({ timeout: 8000 })
  }
  return true
}

// Close any LinkedIn dialog left open (note box, upsell, "invitation limit" notice).
async function closeDialogs(page) {
  for (let i = 0; i < 3; i++) {
    const open = page.locator('dialog[open], [role="dialog"]:visible, [role="alertdialog"]:visible')
    if (!(await open.count().catch(() => 0))) return
    const text = (await open.first().innerText().catch(() => '')).slice(0, 200)
    const btn = open.first().getByRole('button', { name: /^(Dismiss|Cancel|Close|Got it|Not now|Discard)$/i })
    if (await btn.count()) await btn.first().click({ timeout: 3000 }).catch(() => {})
    else await page.keyboard.press('Escape').catch(() => {})
    await human(600, 1100)
    if (/limit/i.test(text)) return text
  }
}

const publicId = (url) => (String(url || '').match(/linkedin\.com\/in\/([^/?#]+)/i) || [])[1] || null

/* ---------------- commands ---------------- */

const commands = {
  async login(page, p) {
    // Signing in from another computer: the window runs hidden here and shows inside the Peers Leads website.
    const stopRemote = p.remote ? await startRemoteView(page, { port: p.remote_port || 8815, token: p.remote_token, width: 1366, height: 860 }) : null
    try { return await commands.loginWait(page, p) } finally { stopRemote?.() }
  },

  async loginWait(page, p) {
    await page.goto('https://www.linkedin.com/login', { waitUntil: 'domcontentloaded' })
    // Wait (up to 10 minutes) for the person to finish signing in, then close.
    const until = Date.now() + 10 * 60 * 1000
    while (Date.now() < until) {
      await sleep(3000)
      const u = page.url()
      if (/linkedin\.com\/(feed|in\/|mynetwork|messaging)/.test(u)) {
        await human(2000, 3000)
        // Tell Peers Leads the sign-in worked (it marks the account Connected).
        fs.writeFileSync(`${p.session_dir}/last-login.json`, JSON.stringify({ ok: true, at: new Date().toISOString() }))
        return { ok: true }
      }
      if (page.isClosed()) break
    }
    return { ok: false, error: 'Sign-in window closed or timed out' }
  },

  async check(page) {
    await page.goto('https://www.linkedin.com/feed/', { waitUntil: 'domcontentloaded', timeout: 60000 })
    await human(2000, 3500)
    if (isLoggedOut(page.url())) return { ok: false, error: 'Not signed in' }
    let name = null, headline = null, profile_url = null
    try {
      await page.goto('https://www.linkedin.com/in/me/', { waitUntil: 'domcontentloaded', timeout: 60000 })
      await human(1500, 2500)
      profile_url = page.url().split('?')[0]
      name = (await page.locator('main h1').first().textContent({ timeout: 8000 }).catch(() => null))?.trim()
        || ((await page.title()).replace(/^\(\d+\)\s*/, '').split('|')[0].trim() || null)
      headline = (await page.locator('main .text-body-medium').first().textContent({ timeout: 4000 }))?.trim() || null
    } catch { /* optional */ }
    // Premium? Members land on "My Premium"; others are sent to the plans page.
    let premium = null
    try {
      await page.goto('https://www.linkedin.com/premium/my-premium/', { waitUntil: 'domcontentloaded', timeout: 45000 })
      await human(2000, 3000)
      const u = page.url()
      const body = (await page.locator('body').innerText({ timeout: 5000 }).catch(() => '')).slice(0, 4000)
      if (/my-premium|manage-premium/.test(u) && !/try premium for|start my free trial|reactivate premium/i.test(body)) premium = true
      else if (/premium\/products|checkout|try premium|start my free trial/i.test(u + ' ' + body)) premium = false
    } catch { /* optional */ }
    return { ok: true, name, headline, profile_url, premium }
  },

  async visit(page, p) {
    await open(page, p.url)
    await page.mouse.wheel(0, 600 + Math.random() * 900)
    await human(2000, 5000)
    return { ok: true }
  },

  async follow(page, p) {
    await open(page, p.url)
    if (await page.locator('main').getByRole('button', { name: /^Following/i }).count()) return { ok: true, note: 'already following' }
    const ok = await viaMoreMenu(page, /^Follow\b/i)
    return ok ? { ok: true } : { ok: false, error: 'Follow button not found' }
  },

  // Photo, headline, current company page details and (for 1st-degree connections) Contact info, using the extension's own readers.
  async details(page, p) {
    await open(page, p.url)
    await human(2500, 3500)
    const ext = (f) => fs.readFileSync(new URL(`../extension/${f}`, import.meta.url), 'utf8')
    await page.evaluate(ext('company.js'))
    await page.evaluate(ext('content.js'))
    let prof = null
    for (let i = 0; i < 8; i++) {
      prof = await page.evaluate(() => window.__peersLeadsRead.readProfile())
      if (!prof.retry) break
      await human(1000, 1500)
    }
    if (!prof?.ok) return { ok: false, error: prof?.error || 'Could not read the profile' }
    let contact_info = null
    if (prof.profile.degree === '1st' || p.contact_info) {
      const ci = await page.evaluate(() => window.__peersLeadsRead.readContactInfo())
      if (ci.ok) contact_info = ci.contact_info
      await human(800, 1200)
    }
    let company = null
    if (prof.profile.company_url) {
      const co = await page.evaluate((u) => window.__peersLeadsCompany(u), prof.profile.company_url).catch(() => null)
      if (co?.ok) company = co.company
    }
    return { ok: true, profile: prof.profile, contact_info, company }
  },

  // Recent posts/reposts on someone's activity page (for the contact timeline and the Like step).
  async posts(page, p) {
    const base = p.url.replace(/\/$/, '')
    await open(page, `${base}/recent-activity/all/`)
    await human(2500, 3500)
    await page.mouse.move(683, 500).catch(() => {})
    for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 900).catch(() => {}); await human(700, 1100) }
    await page.mouse.wheel(0, -4000).catch(() => {})
    await human(800, 1200)
    const data = await page.evaluate((lim) => {
      const clean = (t) => (t || '').replace(/\s+/g, ' ').trim()
      const heads = [...document.querySelectorAll('main h2, main h3')].filter((h) => clean(h.textContent) === 'Feed post')
      const posts = []
      for (const h of heads) {
        let card = h.parentElement
        for (let i = 0; i < 10 && card && !card.querySelector('button[aria-label^="Reaction button state"], button[aria-label*="React Like"]'); i++) card = card.parentElement
        if (!card) continue
        const raw = clean(card.innerText).replace(/^Feed post\s*/, '')
        const react = card.querySelector('button[aria-label^="Reaction button state"], button[aria-label*="React Like"], button[aria-label^="Like"]')
        const label = react?.getAttribute('aria-label') || ''
        const link = card.querySelector('a[href*="/feed/update/"], a[href*="/posts/"]')
        const time = (raw.match(/\b(\d+\s?(?:m|h|d|w|mo|yr)s?)\s*[•·]/) || [])[1] || null
        // Text after the "time •" marker is the post itself.
        const body = time ? raw.slice(raw.indexOf(time) + time.length).replace(/^\s*[•·]\s*(Follow\s*)?/, '') : raw
        // Pictures and video previews in the post (not avatars or logos).
        const imgs = [...card.querySelectorAll('img')].filter((im) => {
          const src = im.currentSrc || im.src || ''
          if (!/media\.licdn\.com|dms\/image/.test(src)) return false
          if (/profile-displayphoto|profile-framedphoto|company-logo|logo_|ghost/i.test(src)) return false
          const r = im.getBoundingClientRect()
          return (im.naturalWidth || r.width) >= 120
        }).map((im) => im.currentSrc || im.src)
        const vid = card.querySelector('video')
        const video = vid ? { poster: vid.getAttribute('poster') || null, src: (vid.currentSrc || vid.src || '').startsWith('http') ? (vid.currentSrc || vid.src) : null } : null
        const doc = card.querySelector('iframe[src*="document"], [class*="document"] img')
        posts.push({
          images: [...new Set(imgs)].slice(0, 4),
          video,
          has_document: !!doc,
          url: link ? link.href.split('?')[0] : null,
          reposted: /reposted this/i.test(raw.slice(0, 120)),
          author: clean(raw.split(/ [•·] | reposted this/)[0]).slice(0, 80),
          time, text: clean(body.replace(/… more.*$/s, '').replace(/\s\d+\s*(\u200b\s*\d*\s*)*$/, '')).slice(0, 600),
          liked: /Reaction button state/i.test(label) ? !/no reaction/i.test(label) : react?.getAttribute('aria-pressed') === 'true',
          index: posts.length,
        })
        if (posts.length >= lim) break
      }
      return { posts, empty: !posts.length }
    }, p.limit || 5)
    return { ok: true, ...data }
  },

  async like(page, p) {
    const r = await commands.posts(page, { ...p, limit: 10 })
    if (!r.posts.length) return { ok: false, error: 'No recent post to like' }
    const target = r.posts.find((x) => !x.liked)
    if (!target) return { ok: true, note: 'already liked their latest posts' }
    const cards = page.locator('main h2, main h3').filter({ hasText: /^Feed post$/ })
    const card = cards.nth(target.index).locator('xpath=ancestor::*[.//button[starts-with(@aria-label,"Reaction button state") or contains(@aria-label,"React Like")]][1]')
    const btn = card.locator('button[aria-label^="Reaction button state"], button[aria-label*="React Like"], button[aria-label^="Like"]').first()
    await btn.scrollIntoViewIfNeeded(); await human(); await btn.click()
    await human(800, 1400)
    return { ok: true, post: target.url, text: (target.text || '').slice(0, 120) }
  },

  async invite(page, p) {
    await open(page, p.url)
    await human(1500, 2500)
    const name = await profileName(page)
    if (await topCard(page, `[aria-label*="Pending"], [aria-label^="Withdraw invitation"]`)) return { ok: true, note: 'already pending' }
    // Only ever click the Connect control that belongs to THIS person (never "people also viewed").
    const target = name ? `[aria-label="Invite ${name.replace(/"/g, '\\"')} to connect"]` : '[aria-label^="Invite "][aria-label$=" to connect"]'
    await closeDialogs(page)
    let opened = await clickTopCard(page, target)
    if (!opened) {
      // Connect can be hidden under "More".
      if (await clickTopCard(page, 'button[aria-label="More"], button[aria-label="More actions"]')) {
        await human(600, 1200)
        const item = page.locator(`[role="menu"] ${target}, [role="menuitem"]${target}, ${target}`).filter({ visible: true }).first()
        if (await item.count()) { await item.click(); opened = true }
      }
    }
    if (!opened) {
      if (await topCard(page, '[aria-label^="Message "]') && !(await topCard(page, '[aria-label$=" to connect"]'))) {
        const first = await page.locator('main').getByText(/·\s*1st/).count()
        if (first) return { ok: true, note: 'already connected', connected: true }
      }
      return { ok: false, error: 'Connect button not found (this profile may only allow Follow)' }
    }
    const addNote = page.getByRole('button', { name: /^Add a note$/i }).or(page.getByText('Add a note', { exact: true }))
    const sendWithout = page.getByRole('button', { name: /^Send without a note$/i })
    await addNote.or(sendWithout).first().waitFor({ timeout: 8000 }).catch(() => {})
    let noteSent = false, noteSkipped = null, left = null
    if (p.note && await addNote.count()) {
      await addNote.first().click(); await human(900, 1600)
      const dlg = page.locator('dialog[open], [role="dialog"]').filter({ hasText: /Add a note to your invitation/i }).last()
      const box = dlg.locator('textarea, [contenteditable="true"], [role="textbox"]').first()
      await box.waitFor({ timeout: 5000 }).catch(() => {})
      const quotaText = await dlg.getByText(/personalized invitations? remaining/i).first().textContent({ timeout: 2000 }).catch(() => '')
      left = quotaText ? parseInt((quotaText.match(/(\d+)/) || [])[1] ?? '1', 10) : null
      if (left === 0 || !(await box.count())) {
        noteSkipped = 'LinkedIn free plan: no personalized notes left this month'
        await dlg.getByRole('button', { name: /^Cancel$/i }).first().click({ timeout: 3000 }).catch(() => {})
        await human(800, 1400)
        await closeDialogs(page)
        if (!p.send_without_note_if_needed) return { ok: false, error: 'note_quota: ' + noteSkipped }
        if (!(await clickTopCard(page, target))) return { ok: false, error: 'Could not reopen the Connect dialog' }
        await sendWithout.first().waitFor({ timeout: 8000 }).catch(() => {})
      } else {
        const max = parseInt((await dlg.getByText(/^\d+\/\d+$/).first().textContent({ timeout: 1500 }).catch(() => '0/300')).split('/')[1], 10) || 300
        await typeSlowly(box, String(p.note).slice(0, max))
        await human()
        if (p.dry_run) {
          const can = await dlg.getByRole('button', { name: /^Send$/i }).count()
          await dlg.getByRole('button', { name: /^Cancel$/i }).first().click().catch(() => {})
          return { ok: can > 0, dry_run: true, note_limit: max, notes_left: left, error: can ? undefined : 'Send button not found' }
        }
        const send = dlg.getByRole('button', { name: /^Send$/i }).first()
        if (await send.isEnabled({ timeout: 3000 }).catch(() => false)) {
          await send.click()
          noteSent = true
        } else {
          // LinkedIn greyed out Send (no personalized notes left): send the invitation without the note.
          noteSkipped = 'LinkedIn did not allow a personalized note right now'
          await dlg.getByRole('button', { name: /^Cancel$/i }).first().click({ timeout: 3000 }).catch(() => {})
          await human(800, 1400)
          await closeDialogs(page)
          if (!p.send_without_note_if_needed) return { ok: false, error: 'note_quota: ' + noteSkipped }
          if (!(await clickTopCard(page, target))) return { ok: false, error: 'Could not reopen the Connect dialog' }
          await sendWithout.first().waitFor({ timeout: 8000 }).catch(() => {})
        }
      }
    }
    if (!noteSent) {
      if (p.dry_run) {
        const can = await sendWithout.count()
        await page.keyboard.press('Escape')
        return { ok: can > 0, dry_run: true, without_note: true, error: can ? undefined : 'Send button not found' }
      }
      if (!(await sendWithout.count())) return { ok: false, error: 'Could not send invitation (weekly limit reached?)' }
      await sendWithout.first().click()
    }
    await human(2000, 3000)
    if (await page.getByText(/weekly invitation limit|reached the weekly|invitation limit/i).count()) { await closeDialogs(page); return { ok: false, error: 'LinkedIn invitation limit reached' } }
    await closeDialogs(page)
    return { ok: true, note_sent: noteSent, note_skipped: noteSkipped, notes_left: left }
  },

  async message(page, p) {
    await open(page, p.url)
    await human(1500, 2500)
    const name = await profileName(page)
    // The Message control of THIS person's top card (not "people you may know").
    const all = page.locator('main a[href*="/messaging/compose/"], main button[aria-label^="Message "]')
    const idx = await all.evaluateAll((els, name) => els.findIndex((e) => {
      const r = e.getBoundingClientRect()
      const label = (e.getAttribute('aria-label') || '').trim()
      const mine = !label || (name && label.toLowerCase().startsWith(('Message ' + name).toLowerCase()))
      return mine && r.width > 0 && r.height > 0 && !e.closest('[inert], aside') && r.top > 60 && r.top < 900
    }), name).catch(() => -1)
    if (idx < 0) return { ok: false, error: 'Message button not found (not connected?)' }
    await human(300, 800)
    await all.nth(idx).click()
    const bubble = page.locator('.msg-overlay-conversation-bubble, .msg-convo-wrapper, main').filter({ has: page.locator('.msg-form__contenteditable') }).last()
    const box = bubble.locator('.msg-form__contenteditable, div[role="textbox"][contenteditable="true"]').last()
    await box.waitFor({ timeout: 10000 })
    const first = (name || '').split(' ')[0]
    // The chat window fills in its header a moment after it opens: give it a few seconds.
    const hasName = async () => {
      const t = ((await bubble.innerText().catch(() => '')) + ' ' + (await page.locator('.msg-overlay-bubble-header, .msg-overlay-conversation-bubble-header').last().innerText().catch(() => ''))).toLowerCase()
      return t.includes(first.toLowerCase())
    }
    let ok = !first
    for (let i = 0; i < 8 && !ok; i++) { ok = await hasName(); if (!ok) await page.waitForTimeout(1000) }
    if (!ok) {
      await clickFirst(page, [page.locator('button[aria-label^="Close your conversation"], button[aria-label*="Close your draft"]')], 1500)
      return { ok: false, error: `Opened a conversation that is not with ${name}; nothing sent` }
    }
    if (p.dry_run) {
      await clickFirst(page, [page.locator('button[aria-label^="Close your conversation"], button[aria-label*="Close your draft"]')], 1500)
      return { ok: true, dry_run: true }
    }
    await typeSlowly(box, p.body)
    await human()
    const sent = await clickFirst(page, [bubble.locator('button.msg-form__send-button'), bubble.getByRole('button', { name: /^Send$/ })], 5000)
    if (!sent) return { ok: false, error: 'Send button not found' }
    await human(1500, 2500)
    await clickFirst(page, [page.locator('button[aria-label^="Close your conversation"], button[aria-label*="Close your draft"]')], 1500)
    return { ok: true }
  },

  // Message someone you're not connected to: InMail (Premium) or a free message to an Open Profile.
  async inmail(page, p) {
    await open(page, p.url)
    await human(1500, 2500)
    const name = await profileName(page)
    const first = (name || '').split(' ')[0]
    // The top card's Message button; for some profiles it sits under "More".
    const findMsg = async () => {
      const all = page.locator('main a[href*="/messaging/compose/"], main button[aria-label^="Message"], main button:has-text("Message")')
      const idx = await all.evaluateAll((els, name) => els.findIndex((e) => {
        const r = e.getBoundingClientRect()
        const label = (e.getAttribute('aria-label') || e.innerText || '').trim().toLowerCase()
        const mine = label === 'message' || (name && label.startsWith(('message ' + name).toLowerCase()))
        return mine && r.width > 0 && r.height > 0 && !e.closest('[inert], aside') && r.top > 60 && r.top < 900
      }), name).catch(() => -1)
      return idx >= 0 ? all.nth(idx) : null
    }
    let btn = await findMsg()
    if (!btn) {
      if (await clickTopCard(page, 'button[aria-label="More actions"], button:has-text("More")')) {
        await human(600, 1200)
        const item = page.locator('.artdeco-dropdown__content--is-open [role="button"], .artdeco-dropdown__content--is-open div[aria-label]').filter({ hasText: /^\s*Message\s*$/i }).first()
        if (await item.count()) btn = item
      }
    }
    if (!btn) return { ok: false, error: 'no_message_button: this profile has no Message option (LinkedIn does not allow messaging them)' }
    await btn.click()
    await human(1500, 2500)
    // Without Premium, LinkedIn shows an upsell instead of the message box.
    const dlg = page.locator('[role="dialog"]:visible').last()
    const dlgText = (await dlg.innerText({ timeout: 1500 }).catch(() => '')).toLowerCase()
    const box = page.locator('.msg-form__contenteditable, div[role="textbox"][contenteditable="true"]').last()
    if (!(await box.isVisible().catch(() => false)) && /premium|inmail|reactivate|try .* free|unlock/.test(dlgText)) {
      await closeDialogs(page)
      return { ok: false, error: 'needs_premium: messaging this person needs LinkedIn Premium (InMail) on this account' }
    }
    await box.waitFor({ timeout: 10000 }).catch(() => {})
    if (!(await box.isVisible().catch(() => false))) return { ok: false, error: 'Message box did not open' }
    const bubble = page.locator('.msg-overlay-conversation-bubble, .msg-convo-wrapper, [role="dialog"], main').filter({ has: box }).last()
    const text = async () => ((await bubble.innerText().catch(() => '')) + ' ' + (await page.locator('.msg-overlay-bubble-header, .msg-overlay-conversation-bubble-header').last().innerText().catch(() => '')))
    let ok = !first
    for (let i = 0; i < 8 && !ok; i++) { ok = (await text()).toLowerCase().includes(first.toLowerCase()); if (!ok) await page.waitForTimeout(1000) }
    if (!ok) {
      await clickFirst(page, [page.locator('button[aria-label^="Close your conversation"], button[aria-label*="Close your draft"]')], 1500)
      return { ok: false, error: `Opened a conversation that is not with ${name}; nothing sent` }
    }
    const t = await text()
    const free = /free message|open profile/i.test(t)
    const m = t.match(/(\d+)\s+(?:InMail\s+)?credits?/i)
    const credits = m ? Number(m[1]) : null
    if (credits === 0 && !free) return { ok: false, error: 'no_credits: no InMail credits left this month' }
    if (p.subject) {
      const subj = bubble.locator('input[name="subject"], input[placeholder*="Subject" i]').last()
      if (await subj.count()) { await typeSlowly(subj, p.subject); await human(400, 900) }
    }
    if (p.dry_run) {
      await clickFirst(page, [page.locator('button[aria-label^="Close your conversation"], button[aria-label*="Close your draft"]')], 1500)
      await closeDialogs(page)
      return { ok: true, dry_run: true, free, credits }
    }
    await typeSlowly(box, p.body)
    await human()
    const send = bubble.locator('button.msg-form__send-button, button.msg-form__send-btn').or(bubble.getByRole('button', { name: /^Send$/ })).first()
    if (!(await send.isEnabled().catch(() => false))) return { ok: false, error: 'Send button not available (no InMail credits?)' }
    await send.click()
    await human(1500, 2500)
    await clickFirst(page, [page.locator('button[aria-label^="Close your conversation"], button[aria-label*="Close your draft"]')], 1500)
    return { ok: true, meta: { inmail: !free, free_message: free, credits_left: credits === null ? null : Math.max(0, credits - (free ? 0 : 1)) } }
  },

  async withdraw(page, p) {
    await open(page, p.url)
    const opened = await clickFirst(page, [page.locator('main').getByRole('button', { name: /^Pending/i })], 4000)
    if (!opened) return { ok: true, note: 'no pending invitation' }
    const ok = await clickFirst(page, [page.getByRole('dialog').getByRole('button', { name: /^Withdraw$/i })], 5000)
    return ok ? { ok: true } : { ok: false, error: 'Withdraw button not found' }
  },

  // New acceptances (pending people who are now 1st-degree) and new message replies.
  async poll(page, p) {
    const accepted = []
    const recent = []
    // Recent connections list.
    await open(page, 'https://www.linkedin.com/mynetwork/invite-connect/connections/')
    // Newest connections first. Scroll so people who accepted while the PC was off are still in view.
    let links = []
    for (let i = 0; i < 8; i++) {
      links = await page.locator('main a[href*="/in/"]').evaluateAll((as) => as.map((a) => a.href))
      if (links.length >= 300 || !(p.pending || []).length) break
      await page.mouse.wheel(0, 2500); await human(1200, 2200)
      const more = page.getByRole('button', { name: /^Show more results$/i }).first()
      if (await more.isVisible().catch(() => false)) { await more.click().catch(() => {}); await human(1200, 2000) }
    }
    for (const href of links.slice(0, 300)) { const id = publicId(href); if (id) recent.push(id.toLowerCase()) }
    for (const c of p.pending || []) {
      const id = (c.public_id || publicId(c.linkedin_url) || '').toLowerCase()
      if (id && recent.includes(id)) accepted.push(c.id)
    }
    // Replies: open the most recent conversations (read or unread) with people we are
    // watching, and return every message they wrote. The server ignores ones it already has.
    const replies = []
    const watch = (p.watch || []).map((n) => n.toLowerCase().replace(/\s+/g, ' ').trim()).filter(Boolean)
    if (watch.length) {
      await open(page, 'https://www.linkedin.com/messaging/')
      await human(2000, 3000)
      const threads = page.locator('li.msg-conversation-listitem')
      const n = Math.min(await threads.count(), p.max_threads || 25)
      for (let i = 0; i < n; i++) {
        try {
          const li = threads.nth(i)
          const name = ((await li.locator('.msg-conversation-listitem__participant-names').first().innerText({ timeout: 2000 })) || '').replace(/\s+/g, ' ').trim()
          if (!name || !watch.includes(name.toLowerCase())) continue
          await li.locator('.msg-conversation-listitem__link').first().click(); await human(1500, 2500)
          const profileHref = await page.locator('.msg-s-profile-card a[href*="/in/"], .msg-thread a[href*="/in/"], .msg-entity-lockup a[href*="/in/"]').first().getAttribute('href', { timeout: 4000 }).catch(() => null)
          const bodies = await page.locator('.msg-s-message-list__event').evaluateAll((evs) => {
            const out = []
            let seenMine = false
            for (const ev of evs) {
              const item = ev.querySelector('.msg-s-event-listitem')
              if (!item) continue
              const other = item.classList.contains('msg-s-event-listitem--other')
              if (!other) { seenMine = true; continue }
              if (!seenMine) continue // only answers to something we sent
              for (const b of ev.querySelectorAll('.msg-s-event-listitem__body')) {
                const t = (b.innerText || '').trim()
                if (t) out.push(t)
              }
            }
            return out.slice(-10)
          })
          if (bodies.length) {
            const url = profileHref ? new URL(profileHref, 'https://www.linkedin.com').href.split('?')[0] : null
            replies.push({ name, url, public_id: publicId(profileHref), bodies, body: bodies[bodies.length - 1] })
          }
        } catch { /* skip thread */ }
      }
    }
    return { ok: true, accepted, replies }
  },

  // People search. Pass a full search URL (LinkedIn or Sales Navigator) or keywords.
  // Find LinkedIn's location id for a place ("Ahmedabad" in "India") using the Locations box
  // in the people-search filters, exactly as a person would pick it. Returns { geo, label }.
  async geo(page, p) {
    const want = String(p.text || '').trim()
    const country = String(p.country || '').trim().toLowerCase()
    if (!want) return { ok: false, error: 'No place given' }
    const u = new URL('https://www.linkedin.com/search/results/people/')
    u.searchParams.set('keywords', String(p.keywords || 'manager')); u.searchParams.set('origin', 'FACETED_SEARCH')
    await open(page, u.href)
    await human(2000, 3000)
    await page.getByRole('button', { name: /^All filters/i }).first().click({ timeout: 10000 })
    await human(1500, 2500)
    const add = page.getByRole('button', { name: /Add a location/i }).first()
    if (await add.count()) { await add.click(); await human(800, 1400) }
    const inp = page.getByPlaceholder(/Add a location/i).first()
    await inp.click({ timeout: 8000 })
    await inp.pressSequentially(want, { delay: 110 })
    await human(2500, 3500)
    const options = await page.locator('[role="option"]').evaluateAll((xs) => xs.map((x) => x.innerText.split('\n')[0].trim()).filter(Boolean))
    const norm = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    const w = norm(want)
    const inCountry = (t) => !country || norm(t).endsWith(norm(country)) || norm(t) === norm(country)
    const pick = options.find((t) => norm(t).startsWith(w + ',') && inCountry(t))
      || options.find((t) => norm(t) === w && inCountry(t))
      || options.find((t) => norm(t).includes(w) && inCountry(t))
    if (!pick) return { ok: false, error: `LinkedIn has no location "${want}"${country ? ' in ' + p.country : ''}`, options }
    await page.locator('[role="option"]').filter({ hasText: pick }).first().click()
    await human(1200, 2000)
    await page.getByText(/^Show results$/i).last().click({ timeout: 8000 })
    await page.waitForURL(/geoUrn=/, { timeout: 15000 }).catch(() => {})
    await human(1500, 2500)
    const ids = JSON.parse(new URL(page.url()).searchParams.get('geoUrn') || '[]')
    if (!ids.length) return { ok: false, error: 'LinkedIn did not apply the location', options }
    return { ok: true, geo: String(ids[ids.length - 1]), ids, label: pick }
  },

  async search(page, p) {
    const profiles = []
    const limit = Math.min(p.limit || 25, 200)
    let url = p.url
    if (!url) {
      const u = new URL('https://www.linkedin.com/search/results/people/')
      u.searchParams.set('keywords', String(p.keywords || '').trim())
      if (p.network && p.network.length) u.searchParams.set('network', JSON.stringify(p.network))
      if (p.geo) u.searchParams.set('geoUrn', JSON.stringify([String(p.geo)])) // country or city filter
      u.searchParams.set('origin', 'FACETED_SEARCH')
      url = u.href
    }
    const skip = new Set(p.skip_ids || [])
    let pageNo = p.start_page || 1
    let lastPage = pageNo
    while (profiles.length < limit && pageNo < (p.start_page || 1) + 10) {
      const u = new URL(url); u.searchParams.set('page', String(pageNo))
      await open(page, u.href)
      await human(2500, 4000)
      await page.mouse.move(683, 500)
      for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, 1500); await human(600, 1200) }
      // Each result card has one main link whose text is "Name • 2nd / headline / location".
      const found = await page.locator('main a[href*="/in/"]').evaluateAll((as) => {
        const seen = new Set(), res = []
        const photoFor = (a) => {
          let c = a
          for (let i = 0; i < 7 && c.parentElement; i++) {
            c = c.parentElement
            const hrefs = new Set([...c.querySelectorAll('a[href*="/in/"]')].map((x) => x.href.split('?')[0]))
            if (hrefs.size > 1) break
            const im = c.querySelector('img[src*="profile-displayphoto"], img[src*="profile-framedphoto"]')
            if (im) return im.src
          }
          return null
        }
        for (const a of as) {
          const href = a.href.split('?')[0]
          const lines = a.innerText.split('\n').map((s) => s.trim()).filter(Boolean)
          const deg = (lines.join(' ').match(/•\s*(1st|2nd|3rd\+?)/) || [])[1]
          if (!deg || seen.has(href)) continue
          seen.add(href)
          const rest = lines.filter((l) => !/^•\s*(1st|2nd|3rd\+?)$/.test(l))
          const name = rest[0].replace(/\s*•\s*(1st|2nd|3rd\+?).*$/, '').trim()
          res.push({ href, name, degree: deg, headline: rest[1] || '', location: rest[2] || '', avatar_url: photoFor(a) })
        }
        return res
      })
      lastPage = pageNo
      if (!found.length) { lastPage = -1; break }
      for (const f of found) {
        if (profiles.length >= limit) break
        if (!f.name || /LinkedIn Member/i.test(f.name)) continue
        const id = publicId(f.href)
        if (skip.has(id)) continue
        const [first_name, ...rest] = f.name.split(' ')
        profiles.push({ first_name, last_name: rest.join(' '), headline: f.headline, location: f.location, linkedin_url: f.href, public_id: id, degree: f.degree, avatar_url: f.avatar_url, connection_status: f.degree === '1st' ? 'connected' : 'none' })
      }
      pageNo++
      if (profiles.length < limit) await human(3000, 6000)
    }
    return { ok: true, profiles, next_page: lastPage === -1 ? null : lastPage + 1, url }
  },

  async connections(page, p) {
    const limit = Math.min(p.limit || 500, 3000)
    await open(page, 'https://www.linkedin.com/mynetwork/invite-connect/connections/')
    await human(2500, 4000)
    const total = await page.locator('main').getByText(/^[\d,]+ connections?$/).first().textContent({ timeout: 5000 }).then((t) => parseInt(t.replace(/\D/g, ''), 10)).catch(() => null)
    const read = () => page.locator('main a[href*="/in/"]').evaluateAll((as) => {
      const seen = new Set(), res = []
      const photoFor = (a) => {
        let c = a
        for (let i = 0; i < 7 && c.parentElement; i++) {
          c = c.parentElement
          const hrefs = new Set([...c.querySelectorAll('a[href*="/in/"]')].map((x) => x.href.split('?')[0]))
          if (hrefs.size > 1) break
          const im = c.querySelector('img[src*="profile-displayphoto"], img[src*="profile-framedphoto"]')
          if (im) return im.src
        }
        return null
      }
      for (const a of as) {
        const href = a.href.split('?')[0]
        const lines = a.innerText.split('\n').map((s) => s.trim()).filter(Boolean)
        if (!lines.length || seen.has(href)) continue
        seen.add(href)
        res.push({ href, name: lines[0], headline: lines[1] || '', avatar_url: photoFor(a) })
      }
      return res
    })
    let items = await read(), stable = 0
    for (let i = 0; i < 80 && items.length < limit; i++) {
      await page.locator('main a[href*="/in/"]').last().scrollIntoViewIfNeeded().catch(() => {})
      await page.mouse.move(683, 500); await page.mouse.wheel(0, 2500); await human(2500, 4500)
      if (i % 4 === 3) await human(8000, 15000) // read in small batches, with a pause between them
      const more = page.getByRole('button', { name: /Show more results|Load more|Show more/i })
      if (await more.count()) await more.first().click().catch(() => {})
      const next = await read()
      stable = next.length === items.length ? stable + 1 : 0
      items = next
      if (stable >= 3 || (total && items.length >= total)) break
    }
    const profiles = items.slice(0, limit).map((it) => {
      const [first_name, ...rest] = it.name.split(' ')
      return { first_name, last_name: rest.join(' '), headline: it.headline, linkedin_url: it.href, public_id: publicId(it.href), avatar_url: it.avatar_url, connection_status: 'connected' }
    })
    return { ok: true, profiles, total }
  },
}

/* ---------------- main ---------------- */

;(async () => {
  if (!commands[command]) { out({ ok: false, error: `Unknown command: ${command}` }); process.exit(1) }
  let ctx
  try {
    const p = await readPayload()
    if (command === 'login') p.headless = !!p.remote
    ctx = await launch(p)
    const page = ctx.pages()[0] || await ctx.newPage()
    const res = await commands[command](page, p)
    out(res)
  } catch (e) {
    const msg = String(e?.message || e)
    out({ ok: false, error: msg, signed_out: msg.startsWith('signed_out') })
  } finally {
    try { await ctx?.close() } catch { /* ignore */ }
  }
})()
