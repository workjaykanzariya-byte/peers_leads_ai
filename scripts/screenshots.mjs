// Captures screenshots of every Peers Leads screen for the walkthrough doc.
// Run: node scripts/screenshots.mjs   (needs the app running and the QA account from `php artisan leads:qa`)
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
const require = createRequire(path.resolve('automation/package.json'))
const { chromium } = require('playwright-core')

const creds = JSON.parse(fs.readFileSync('backend/.qa-credentials', 'utf8'))
const res = await fetch('http://127.0.0.1:8810/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(creds) })
const { token } = await res.json()

const shots = [
  ['01-home', '/'], ['02-knowledge-base', '/knowledge-base'], ['03-contacts', '/contacts'], ['04-connections', '/connections'],
  ['05-campaigns', '/campaigns'], ['06-builder-sequence', '/campaigns/1/edit', 'Sequence'], ['07-campaign-stats', '/campaigns/1'],
  ['08-inbox', '/inbox', 'conv'], ['09-replies-to-approve', '/inbox?tab=approve', 'conv'], ['10-pipeline', '/pipeline'], ['11-reminders', '/reminders?status=all'],
  ['12-social-signals', '/social-signals'], ['13-linkedin-accounts', '/linkedin-accounts'], ['14-email-accounts', '/email-accounts'],
  ['15-settings-safety', '/settings/safety'], ['16-settings-templates', '/settings/templates'], ['17-settings-icp', '/settings/icp'], ['18-integrations', '/integrations'],
]
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
await ctx.addInitScript((t) => localStorage.setItem('pl_token', t), token)
const page = await ctx.newPage()
for (const [name, url, extra] of shots) {
  await page.goto('http://127.0.0.1:5180' + url, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)
  if (extra === 'Sequence') { await page.getByRole('button', { name: /Sequence/ }).first().click().catch(() => {}); await page.waitForTimeout(800) }
  if (extra === 'conv') { await page.locator('button:has(.rounded-full)').filter({ hasText: /ago|now/ }).first().click().catch(() => {}); await page.waitForTimeout(1500) }
  await page.screenshot({ path: `docs/screenshots/${name}.png` })
  console.log('saved', name)
}
await browser.close()
