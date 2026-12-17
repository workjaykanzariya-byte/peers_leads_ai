// Peers Leads product demo. Usage: node video.mjs [scene ...]  (no args = all scenes)
import fs from 'node:fs'
import { open, Clip, sleep, tinker, concat } from './rec.mjs'
import { creds } from './pw.mjs'
import { execSync } from 'node:child_process'

const want = process.argv.slice(2)
const run = (n) => !want.length || want.includes(n)
const stub = fs.readFileSync('extstub.js', 'utf8').replace('__TOKEN__', creds.token)
const { browser, page } = await open({ initScripts: [stub] })
page.on('pageerror', (e) => console.log('pageerror', e.message))
const backend = 'D:/Office Work/Peers Leads/backend'
const demoEnv = { ...process.env, DB_DATABASE: 'peers_leads_demo' }
const tick = (n = 1) => { for (let i = 0; i < n; i++) execSync('php artisan leads:tick --force', { cwd: backend, env: demoEnv, stdio: 'ignore' }) }
const enrich = () => execSync(`php artisan tinker --execute="require 'C:/Users/123/AppData/Local/Temp/claude/s/369698881832/scratchpad/demo/enrich.php';"`, { cwd: backend, env: demoEnv, encoding: 'utf8' })

const logo = `<div class="logo"><b>PL</b>Peers Leads</div>`
const chapter = (n, title, sub) => `<div class="num">${String(n).padStart(2, '0')}</div><h1>${title}</h1><h2>${sub}</h2>`
const clips = []
const rec = async (name, fn) => { if (!run(name)) return; const c = new Clip(page, name); await c.start(); try { await fn(c) } finally { clips.push(await c.stop()); console.log('clip', name) } }

if (run('reset')) {
  tinker("foreach (['messages','conversations','activities','campaign_leads','campaigns','reminders','contacts','contact_lists'] as $t) DB::table($t)->delete(); echo 'reset';")
}

// ---------- 0. Intro ----------
await page.goto('http://127.0.0.1:5181/'); await sleep(2500)
await rec('a_intro', async (c) => {
  await c.card(`${logo}<h1>LinkedIn outreach,<br>on autopilot</h1><h2>Our own in-house platform: find the right people, run personalised campaigns,<br>and turn replies into meetings.</h2>
    <ul><li>Lead search</li><li>Campaign builder</li><li>Auto invites &amp; messages</li><li>Photos, email &amp; phone</li><li>Company details</li><li>Inbox &amp; pipeline</li><li>Chrome extension</li></ul>`, 6500)
  await c.card(chapter(1, 'Connect LinkedIn', 'Every action runs through your own LinkedIn account, from its own secure browser.'), 3500)
  await c.uncard(900)
  await c.caption('Home', 'Your outreach, at a glance', 'A three-step setup: connect LinkedIn, find leads, launch a campaign.', 3500)
  await c.ring('text=Get started >> xpath=ancestor::div[contains(@class,"card")][1]', null, 6)
  await sleep(1800); await c.unring(); await c.hideCaption()
})

// ---------- 1. LinkedIn account ----------
await rec('b_account', async (c) => {
  await c.click('a[href="/linkedin-accounts"]', { after: 1800 })
  await c.caption('LinkedIn accounts', 'Your LinkedIn profile, connected', 'Campaigns send from this account. Status, working hours and activity are tracked here.')
  await c.ring('tbody tr', 'Connected and ready to send')
  await sleep(2500); await c.unring()
  await c.click('button:has-text("Add account")', { after: 1200 })
  await c.caption('Add an account', 'Sign in with a real browser window', 'You log in to LinkedIn yourself. Peers Leads never sees or stores your password.')
  await c.click('button:has-text("Real browser")', { after: 600 })
  await c.ring('button:has-text("Real browser")', 'Own Chrome profile per account, stays signed in')
  await sleep(3200); await c.unring()
  await page.keyboard.press('Escape'); await sleep(800)
  await c.hideCaption()
})

// ---------- 2. Campaign builder ----------
await rec('c_builder', async (c) => {
  await c.card(chapter(2, 'Build a campaign', 'Tell it who to find. Design the steps. Launch. It does the rest.'), 3300)
  await c.uncard()
  await c.click('a[href="/campaigns"]', { after: 1500 })
  await c.click('button:has-text("Create campaign")', { after: 1200 })
  await c.caption('Campaign types', 'Pick what the campaign should do', 'Sequence, invitations, messages to connections, warm-up, InMail or email finder.')
  await c.ring('button:has-text("Sequence")', 'Most popular: the full multi-step flow')
  await sleep(2600); await c.unring()
  await c.click('button:has-text("Sequence")', { after: 2200 })
  // Step 1: channels + name
  await c.caption('Step 1 · Channels', 'LinkedIn only, LinkedIn + email, or email only', 'Then give the campaign a name only your team sees.')
  await c.type('input.input >> nth=0', 'Business Development Managers · Ahmedabad', 45)
  await sleep(900)
  await c.click('button:has-text("Continue")', { after: 1800 })
  // Step 2: leads
  await c.caption('Step 2 · Leads', 'Type who you want. It searches LinkedIn for you.', 'Same words you would type in LinkedIn search. New people are added as the campaign runs.')
  await c.ring('button:has-text("Find people on LinkedIn")', null, 6); await sleep(1500); await c.unring()
  await c.type('input[placeholder^="e.g. Laravel"]', 'Business Development Manager', 70)
  await sleep(600)
  await c.ring('input[placeholder="No limit"] >> xpath=..', 'No cap: keeps finding people until LinkedIn runs out')
  await sleep(2600); await c.unring()
  await c.type('input[type="number"] >> nth=1', '25', 90)
  await c.click('button:has-text("Continue")', { after: 1800 })
  // Step 3: sequence
  await c.caption('Step 3 · Sequence', 'Visit, invite, thank-you, follow-ups', 'Every step has its own timing. Messages are personalised with {first_name}, {company} and more.')
  await c.ring('text=1. Visit profile >> xpath=ancestor::div[contains(@class,"rounded")][1]', 'Shows up in their "who viewed your profile"'); await sleep(2400); await c.unring()
  await c.ring('textarea >> nth=0', 'Personal note, filled in for each person'); await sleep(2800); await c.unring()
  await c.ring('label:has-text("Let AI write it") >> nth=0', 'Or let AI write a unique note per person', 6); await sleep(2300); await c.unring()
  await c.caption('Step 3 · Branches', 'Different paths for accepted and not accepted', 'Accepted: thank-you message and follow-ups. Not accepted: free InMail, then withdraw the invite.')
  await c.ring(':text-is("If accepted")', 'Thank-you + 2 follow-ups', 10); await sleep(2400)
  await c.ring(':text-is("If not accepted")', 'InMail, then withdraw after a day', 10); await sleep(2400); await c.unring()
  await c.click('button:has-text("Continue")', { after: 1800 })
  // Step 4: sending
  await c.caption('Step 4 · Sending', 'Choose the account and the schedule', 'Stops automatically when someone replies, and skips people another campaign already reached.')
  await c.ring('select >> nth=0', 'Sends from your connected LinkedIn'); await sleep(2200)
  await c.ring('text=Stop the sequence when someone replies >> xpath=ancestor::div[contains(@class,"card") or contains(@class,"rounded")][1]', null, 6); await sleep(2400); await c.unring()
  await c.click('button:has-text("Continue")', { after: 1800 })
  // Step 5: review
  await c.caption('Step 5 · Review & launch', 'Check everything once, then launch', 'Seven steps, one sender, unlimited leads for "Business Development Manager".')
  await c.ring('text=Visit profile >> xpath=ancestor::div[contains(@class,"card")][1]', null, 6); await sleep(3000); await c.unring()
  await c.click('button:has-text("Launch campaign")', { after: 2500 })
  await c.hideCaption()
})

// ---------- off camera: let the campaign run ----------
if (run('simulate')) {
  for (let i = 0; i < 60; i++) {
    tick(1); if (i % 3 === 0) enrich()
    const s = tinker("echo json_encode(['leads'=>App\\Models\\CampaignLead::count(),'replies'=>App\\Models\\Message::where('direction','in')->count()]);").trim().split('\n').pop()
    console.log('tick', i, s)
    const j = JSON.parse(s); if (j.leads >= 60 && j.replies >= 10) break
    await sleep(8000)
  }
  enrich()
  // Spread past activity across the last 10 days so the charts look like real usage.
  tinker("foreach (App\\Models\\Activity::all() as $i => $a) { $d = now()->subDays($i % 10)->subMinutes(random_int(0, 600)); DB::table('activities')->where('id', $a->id)->update(['created_at' => $d, 'updated_at' => $d]); } echo 'spread';")
}

// ---------- 3. Campaign running ----------
await rec('d_running', async (c) => {
  await c.card(chapter(3, 'It runs by itself', 'Visits, invitations, messages and follow-ups go out on schedule. Replies stop the sequence.'), 3300)
  await c.go('/campaigns', 2000)
  await c.uncard()
  await c.caption('Campaigns', 'Running, drafts, stopped, completed', 'Stop and restart any time. History is always kept.')
  await c.ring('tbody tr >> nth=0', 'Live progress for every campaign'); await sleep(2400); await c.unring()
  await c.click('tbody tr >> nth=0 >> a >> nth=0', { after: 2500 })
  await c.caption('Campaign detail', 'Every lead and every step, in real time', 'Invited, accepted, messaged and replied, with the profile photo of each person.')
  await c.ring('main .grid >> nth=0', null, 6); await sleep(3000); await c.unring()
  await c.zoom('table', 1.25); await sleep(2600); await c.zoom(null, 1); await sleep(600)
  await c.click('tbody tr >> nth=1 >> button >> nth=0', { after: 2200 })
  await c.caption('Lead timeline', 'Exactly what happened, and when', 'Profile visit, invitation, acceptance, messages and the reply, step by step.')
  await sleep(3500)
  await page.keyboard.press('Escape'); await sleep(700)
  await c.hideCaption()
})

// ---------- 4. Contacts ----------
await rec('e_contacts', async (c) => {
  await c.card(chapter(4, 'Every lead, fully detailed', 'Photo, title, company, email, phone and the campaign they came from.'), 3300)
  await c.go('/contacts', 2500)
  await c.uncard()
  await c.caption('Contacts', 'All your leads in one list', 'Photos, email and phone with one-click copy, and which campaign each person is in.')
  await c.ring('thead', null, 4); await sleep(2200); await c.unring()
  await c.zoom('tbody tr >> nth=1', 1.35); await sleep(2800); await c.zoom(null, 1); await sleep(500)
  // open a contact that has a phone
  const row = page.locator('tbody tr', { hasText: '+91' }).first()
  await c.click(row.locator('button').first(), { after: 2200 })
  await c.caption('Contact panel', 'Everything about one person', 'Email and mobile from LinkedIn with copy buttons, plus the full company profile.')
  await sleep(2500)
  await c.ring('text=Read more >> xpath=ancestor::div[contains(@class,"rounded-xl")][1]', 'Company: website, phone, size, industry, HQ, founded', 6); await sleep(3500); await c.unring()
  await c.scroll(900, 14, 'text=Read more')
  await c.caption('Contact panel', 'Their latest LinkedIn posts', 'Great openers for a personal message. Activity history is right below.')
  await sleep(3500)
  await page.keyboard.press('Escape'); await sleep(700)
  await c.hideCaption()
})

// ---------- 5. Inbox ----------
await rec('f_inbox', async (c) => {
  await c.card(chapter(5, 'Replies in one inbox', 'Every LinkedIn reply lands here, sorted by intent, with an AI-drafted answer.'), 3300)
  await c.go('/inbox', 2500)
  await c.uncard()
  await c.caption('Inbox', 'All conversations from all campaigns', 'Interested, question, objection, out of office: each reply is labelled automatically.')
  await sleep(2500)
  const conv = page.locator('main button', { hasText: 'happy to talk' }).first()
  if (await conv.count()) await c.click(conv, { after: 2200 })
  await c.caption('Inbox', 'Answer without leaving Peers Leads', 'Read the whole thread, reply, and see the lead details on the side.')
  await sleep(4000)
  await c.hideCaption()
})

// ---------- 6. Pipeline ----------
await rec('g_pipeline', async (c) => {
  await c.card(chapter(6, 'Pipeline', 'Replies become deals. Drag them from New reply to Meeting booked to Won.'), 3300)
  await c.go('/pipeline', 2500)
  await c.uncard()
  await c.caption('Pipeline', 'Each card is a real conversation', 'Photo, name, title, company, ICP score, campaign and the latest message.')
  await sleep(2500)
  const card = page.locator('[draggable="true"]', { hasText: /call|more|details|Sounds/i }).first()
  const target = page.locator('text=Meeting booked').first()
  const a = await c.moveTo(card)
  const tb = await c.rect(target)
  await page.mouse.move(a.x, a.y); await page.mouse.down()
  await c.ev(([x, y]) => window.__demo.cursor(x, y), [tb.x + 60, tb.y + 140])
  await card.dragTo(target, { targetPosition: { x: 30, y: 10 } }).catch((e) => console.log('drag', e.message))
  await page.mouse.up(); await sleep(1500)
  await c.caption('Pipeline', 'Moving a card updates the lead', 'Interested, Meeting, Won and Lost also set the lead status that feeds every report.')
  await sleep(3500)
  await c.hideCaption()
})

// ---------- 7. Chrome extension ----------
await rec('h_extension', async (c) => {
  await c.card(chapter(7, 'Chrome extension', 'Lead details and one-click save, right next to any LinkedIn profile.'), 3300)
  await page.goto('http://127.0.0.1:5181/showcase'); await sleep(3500)
  await c.uncard()
  const f = () => page.frame({ url: /panel/ })
  await c.ev(() => window.step(1)); await sleep(2500)
  await c.ev(() => window.step(2))
  const btn = await f().locator('#getContact').boundingBox(); const fr = await page.locator('#panel').boundingBox()
  await c.ev(([x, y]) => window.__demo.cursor(x, y), [fr.x + btn.x + btn.width / 2, fr.y + btn.y + btn.height / 2]); await sleep(900)
  await c.ev(([x, y]) => window.__demo.ripple(x, y), [fr.x + btn.x + btn.width / 2, fr.y + btn.y + btn.height / 2])
  await f().locator('#getContact').click(); await sleep(3000)
  await c.ev(() => window.step(3))
  await f().evaluate(() => document.getElementById('companyBox').scrollIntoView({ behavior: 'smooth' })); await sleep(3200)
  await c.ev(() => window.step(4))
  await f().evaluate(() => document.getElementById('save').scrollIntoView({ behavior: 'smooth', block: 'center' })); await sleep(1500)
  const sb = await f().locator('#save').boundingBox()
  await c.ev(([x, y]) => window.__demo.cursor(x, y), [fr.x + sb.x + sb.width / 2, fr.y + sb.y + sb.height / 2]); await sleep(900)
  await c.ev(([x, y]) => window.__demo.ripple(x, y), [fr.x + sb.x + sb.width / 2, fr.y + sb.y + sb.height / 2])
  await f().locator('#save').click(); await sleep(3000)
  await c.hideCursor()
})

// ---------- 8. Results + outro ----------
await rec('i_results', async (c) => {
  await c.card(chapter(8, 'Results at a glance', 'Acceptance rate, messages, replies and the full lead funnel, updated live.'), 3300)
  await page.goto('http://127.0.0.1:5181/'); await sleep(3000)
  await c.uncard()
  await c.caption('Dashboard', 'How outreach is performing', 'Invitations, acceptance rate, messages sent and reply rate for the last 30 days.')
  await c.ring('main .grid >> nth=1', null, 6); await sleep(3000); await c.unring()
  await c.caption('Dashboard', 'Activity and lead funnel', 'Contacts → invited → connected → replied → interested.')
  await c.zoom('text=Lead funnel', 1.3); await sleep(3000); await c.zoom(null, 1); await sleep(800)
  await c.hideCaption()
  await c.card(`${logo}<h1>Built in-house.<br>Ready to use today.</h1><h2>Find leads · Run campaigns · Enrich contacts · Manage replies · Close deals</h2>
    <ul><li>Unlimited campaigns &amp; leads</li><li>Runs from your own LinkedIn</li><li>Your data stays with us</li></ul>`, 6000)
})

await browser.close()
if (!want.length || want.includes('final')) {
  const all = fs.readdirSync('clips').filter((f) => /^[a-i]_.*\.mp4$/.test(f)).sort().map((f) => 'clips/' + f)
  console.log('final', concat(all.map((f) => process.cwd().replace(/\\/g, '/') + '/' + f), process.cwd() + '/Peers-Leads-demo.mp4'))
}
