# Peers Leads: QuickLead study and build spec

Written 10 Dec 2026. Source: jay's QuickLead trial (app.quicklead.io, version 3.9.5, looked at read-only), the QuickLead website and the official promo video (youtube.com/watch?v=NWp6ewrad1Q).

Peers Leads is our internal, single-company version of the same workflow. It matches QuickLead's features and flows, with its own design, wording and branding (teal "Peers Leads" look, our own copy). It is not a SaaS: one company, several users, several LinkedIn accounts.

> **LinkedIn rules.** LinkedIn's User Agreement forbids software that automates visits, invitations and messages. Every tool in this category, QuickLead included, risks the LinkedIn account being restricted. Peers Leads therefore ships with conservative daily limits, working hours, random human-like gaps, and **Simulation mode on by default**. Live sending needs an owner to switch it on explicitly in Settings → Safety.

---

## 1. What QuickLead is

A cloud LinkedIn (plus email) outreach tool. You connect your LinkedIn account(s), import prospects, score them against your ideal customer profile (ICP), run multi-step sequences (visit profile → invite → thank-you message → follow-ups, with branches for accepted / not accepted / replied), and handle every reply in one inbox where an AI drafts answers from your knowledge base. Leads move through a pipeline board, and reminders make sure follow-ups happen.

Promo video summary: manual outreach is slow (20 invites by hand by noon, replies scattered across tabs, follow-ups in spreadsheets). QuickLead runs timed profile visits, personalised connection requests and follow-ups 24/7, stops as soon as someone replies, gives managers a single smart inbox, a live pipeline, separate workspaces, multiple LinkedIn accounts, HubSpot/Zoho sync and a social-signals dashboard.

## 2. QuickLead screens and features (inventory)

| # | Area | What QuickLead has |
|---|------|--------------------|
| 1 | **Home** | "Get started" checklist (connect LinkedIn, import leads, create first campaign, progress x of 3), LinkedIn accounts card (status: connected / expired / needs attention, Reconnect, Reconnect link, Settings, Add mailbox), Integrations card, MCP server card, Settings card (Workspaces, Templates) |
| 2 | **Knowledge base → Info** | Read website to auto-fill; Company & offer (company name, who you help, what you sell, value proposition); FAQs; Objections; Goal (book a meeting / get phone / get email / send a resource / reach the right person / custom), "when it counts as done", booking link, what to do when interested (share link / suggest two times / ask what works); Proof points; Never say |
| 3 | **Knowledge base → Writing style** | Learn style from last 50 sent messages; tone (friendly / professional / formal), length (short / medium / long), personalisation (light / medium / deep), how messages open, how they end, words to use, words to avoid, do, don't |
| 4 | **Knowledge base → Replies** | AI reply assistant on/off (drafts only, nothing sent until approved); which replies (campaign replies / all inbox replies, filtering out non-business); per-category behaviour: Interested, Conversation, Question, Objection, Not interested, Out of office, Needs your answer; send every reply to Slack; where to approve (Inbox "Replies to approve", Slack) |
| 5 | **Knowledge base → Test replies** | Sandbox chat with a sample lead, quick example replies, see what the AI would answer |
| 6 | **Knowledge base → Profiles** | Every LinkedIn profile and mailbox per workspace, which knowledge base each profile uses, needs-attention filter, add LinkedIn account / email account, start email setup |
| 7 | **Do-not-contact list** | People, companies, domains and emails never to contact |
| 8 | **Contacts** | Lists sidebar (add list, search), table (name, headline, ICP score, tags, actions), search, filters, edit columns, Blocked, Export, Import (Sales Navigator, LinkedIn search, CSV) |
| 9 | **Connections** | Lists (all, my connections), sync connections from LinkedIn, pending requests (withdraw), export, table (name, headline, connected date, tag) with pagination |
| 10 | **Campaigns** | Tabs Drafted / Running / Paused / Archived / Completed with counts, search, table (campaign, campaign time, local time, action). Create types: **Warm up, Invitation, Send message, InMail, Email finder, Sequence** |
| 11 | **Campaign builder** | 4 steps: 1 Channels (LinkedIn only / LinkedIn + email) and name, 2 Sequence (steps and messages, visual builder with branches: visit profile, like post, comment, invite, wait, accepted / not accepted branches, AI message, follow-up, free Open Profile InMail, withdraw invite after N days), 3 Sending (days and hours, prospect time zone), 4 Review & launch. Duplicate-contact check across running campaigns. A/B variants. Stops on reply |
| 12 | **Inbox** | LinkedIn / Email / Replies to approve tabs; Inbox / Archived; All / Unread / Needs your reply / Waiting for their reply; filters by status, campaign, tags, assigned to me; conversation thread, reply box |
| 13 | **Pipeline** | Boards with custom stages (new, contacted, replied, meeting, won), drag conversations between stages, switch back to inbox list |
| 14 | **Reminder / Scheduler** | Follow-ups and scheduled messages for contacts: name, scheduled for, details, actions, search |
| 15 | **Social Signal** | Add signal (keyword / hashtag / profile), counters: contacts captured, post creators, post likers, post commenters; Posts view and Signals view |
| 16 | **LinkedIn accounts** | Table: account, status, knowledge base, invitations (accepted / pending), messages (replies), campaigns running, contacts, connections; invite to connect, add account, needs attention filter; per-account settings (limits, working hours) |
| 17 | **Email accounts** | Mailboxes (Gmail, Outlook, SMTP, CSV bulk), new mailboxes start at 5 emails/day and ramp up over 3 weeks (warm-up), Domain health, Do-not-contact list |
| 18 | **Settings** | Profile (name, email, WhatsApp number), Appearance (light / dark / system), Workspaces, Team & access (roles owner / admin / member and permission matrix, seats), Templates (invitation, message, InMail, predefined sequence; 10 library templates, "use as a starting point", new template) |
| 19 | **Integrations** | HubSpot, Zoho, Slack, webhooks and more; MCP server (74 tools to control QuickLead from an AI assistant) |
| 20 | **Daily limits widget** | Sidebar card showing what is left today |
| 21 | **ICP scoring** | AI scores each prospect 0–100 against your ideal customer; campaigns can skip below a threshold |
| 22 | **Stats** | Per campaign: prospects, acceptance rate, reply rate, meetings; per account: invitations, messages, replies |

## 3. Peers Leads build: how each item maps

| QuickLead | Peers Leads |
|-----------|-------------|
| Home | Dashboard: get-started checklist, KPI tiles (invites, acceptance, replies, meetings), 14-day activity chart, LinkedIn accounts with status and quick actions, daily-limit usage |
| Knowledge base (4 tabs) | Same four tabs. AI runs locally on Ollama (llama3.2 / qwen3.5) on this PC, so no AI credits. Website reader fills company fields |
| Profiles + Do-not-contact | Same, DNC supports profile URL, email, domain, company, keyword; checked before every action |
| Contacts | Lists, search, filters (ICP, tag, status, list), column chooser, blocked, CSV export, import from CSV, pasted profile URLs, LinkedIn / Sales Navigator search URL (browser driver) |
| Connections | Connected contacts, pending invites with withdraw, sync (browser driver), export |
| ICP scoring | Settings → ICP profile: target titles (e.g. Owner, Founder, CEO, CFO, Director), seniority, industries, locations, company sizes, excluded words. Rule score 0–100 with reasons, optional AI re-score |
| Campaigns (6 types) | Same 6 types. Each type is a preset of the sequence engine |
| Builder (4 steps) | Channels → Leads (pick list / ICP threshold, duplicate check) → Sequence (step list with branches for accepted / not accepted / replied, waits, A/B variants, personalisation variables `{first_name}` `{company}` …, AI-written message option) → Sending (account, days, hours, time zone, limits) → Review & launch |
| Engine | Scheduler tick every minute: picks due leads, respects working hours, per-account daily limits, random gaps, DNC, stop on reply, withdraw after N days. Two drivers: **Simulated** (default; realistic acceptance and replies for testing) and **Browser** (real LinkedIn via a local Chromium profile you sign into yourself; locked behind Live mode) |
| Inbox | LinkedIn / Email / Replies to approve, same filters, thread view, AI draft, approve / edit / reject, tags, assign, archive, add to pipeline, set reminder |
| AI reply assistant | Classifies each reply (interested, conversation, question, objection, not interested, out of office, needs your answer), drafts per knowledge base, nothing sent until approved; Slack notify via webhook |
| Pipeline | Boards with custom coloured stages, drag-and-drop cards |
| Reminders | Reminders and scheduled messages, auto-created for out-of-office replies |
| Social signals | Keyword / hashtag / profile signals, posts view, captured creators / likers / commenters become contacts, push to list → campaign |
| LinkedIn accounts | Table with stats, add account, per-account limits and working hours, knowledge base, status, reconnect |
| Email accounts | SMTP / Gmail / Outlook (app password) mailboxes, warm-up ramp 5/day → limit over 3 weeks, domain health (MX, SPF, DMARC lookup), test send |
| Settings | Profile, appearance (light/dark/system), workspaces, team & roles (owner/admin/member), templates library, ICP profile, safety (live mode, global pause), integrations |
| Integrations | Slack webhook, generic webhook, HubSpot (private app token) contact sync, Zoho placeholder, Ollama; personal API tokens for the REST API |
| Daily limits widget | Sidebar card per account |

## 4. Safe default limits (per LinkedIn account, per day)

| Action | Default | Max allowed in UI |
|--------|---------|-------------------|
| Connection invitations | 20 | 35 |
| Messages | 40 | 80 |
| Profile visits | 60 | 120 |
| InMails (Open Profile) | 10 | 25 |
| Likes / follows | 30 | 60 |
| Withdraw pending invites after | 21 days | |
| Working hours | Mon–Fri 09:00–18:00, account time zone | |
| Gap between actions | random 2–6 minutes | |

## 5. Tech stack

- Frontend: React 19 + Vite + Tailwind CSS, React Router, Recharts. `frontend/`, dev server http://127.0.0.1:5180
- Backend: Laravel 12 (PHP 8.2), Sanctum token auth, REST API under `/api`. `backend/`, http://127.0.0.1:8810
- Database: PostgreSQL 18, own cluster in `database/pgdata`, port 5434, database `peers_leads`. Open it in pgAdmin by adding a server: host 127.0.0.1, port 5434, user `peers_leads` (password in `database/.pg-app-password`).
- Scheduler: `php artisan schedule:work` runs `leads:tick` every minute.
- AI: local Ollama (http://127.0.0.1:11434), falls back to templates if Ollama is off.

## 6. Data model (PostgreSQL)

users (role owner/admin/member) · workspaces · knowledge_bases · linkedin_accounts (limits, working_hours, driver, status) · email_accounts · contact_lists · contacts (ICP score, tags, connection status, lead status) · dnc_entries · templates · campaigns (type, status, steps JSON, schedule, settings) · campaign_leads (per-lead progress) · activities (every action, used for limits and stats) · conversations · messages (pending_approval for AI drafts) · pipeline_boards / pipeline_stages · reminders · social_signals / signal_posts / signal_engagements · integrations · app_settings.

## 7. Out of scope / differences

- No billing, credits, seats or affiliate program (internal tool).
- QuickLead's own data sources (email finder database, cloud browsers) are replaced by: pattern-based email guessing with MX check, and a local browser driver.
- MCP server: replaced by the REST API with personal tokens (an MCP wrapper can be added later).
