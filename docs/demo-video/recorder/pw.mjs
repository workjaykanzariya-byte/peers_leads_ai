import { createRequire } from 'node:module'
const require = createRequire('D:/Office Work/Peers Leads/automation/package.json')
export const { chromium } = require('playwright-core')
import fs from 'node:fs'
export const creds = JSON.parse(fs.readFileSync(new URL('./creds.json', import.meta.url)))
