# Walkthrough: how QuickLead works, and how Peers Leads does the same

Written 10 Dec 2026. Each step says what you do in QuickLead (from jay's trial at app.quicklead.io and the promo video), then where the same thing is in Peers Leads, with a screenshot of our app. Screenshots are in `docs/screenshots/` and were taken in Simulation mode with test data.

To follow along: double-click `start.bat`, open http://127.0.0.1:5180, and create the owner account on first run.

---

## The idea in one paragraph

Both tools do the same job. You connect a LinkedIn account, tell the tool who your ideal customer is (for us: business owners, founders, CEOs, CFOs), import prospects, and build a sequence: visit the profile, send a connection request with a short note, thank them when they accept, and follow up a few times. The tool runs this slowly inside safe daily limits and office hours, stops the moment someone replies, and puts every reply in one inbox where an AI drafts the answer from your company info. You approve the draft, move the lead through a pipeline, and set reminders for follow-ups. The difference: QuickLead is a paid cloud service; Peers Leads runs on our own PC with our own database and local AI, and starts in Simulation mode so nothing reaches LinkedIn until the owner turns Live mode on.

---

## Step 1. Home

**QuickLead:** a "Get started" checklist (connect LinkedIn, import leads, create first campaign), cards for your LinkedIn accounts, integrations and settings.

**Peers Leads:** Home shows the same checklist until it's done, then the numbers that matter: invitations sent, acceptance rate, messages, reply rate, a 14-day activity chart, the lead funnel (contacts → invited → connected → replied → interested), replies waiting for approval, and each LinkedIn account with today's usage. The sidebar card shows today's daily limits. The pill at the top always says whether you are in Simulation or Live mode.

![Home](screenshots/01-home.png)

## Step 2. Connect a LinkedIn account and set limits

**QuickLead:** LinkedIn accounts page, connect your account in its cloud browser, then per-account settings for daily limits and working hours.

**Peers Leads:** LinkedIn accounts → **Add account**.
- **Simulated**: safe testing, never touches LinkedIn. Start here.
- **Real browser**: opens a Chrome window on this PC; you sign in to LinkedIn yourself (we never see the password). It only sends when Live mode is on.

The gear icon opens **Daily limits** (sliders with a safety cap: invites 20, max 35; messages 40, max 80; visits 60, max 120; InMail, likes, follows), **Working hours** (days, start, end, time zone), **Profile** (knowledge base, Premium, Sales Navigator) and **Connection** (sign-in window, check session). The table shows status, today's usage, invitations, acceptance, replies, campaigns and hours, like QuickLead's.

![LinkedIn accounts](screenshots/13-linkedin-accounts.png)

## Step 3. Teach the AI about the company (Knowledge base)

**QuickLead:** Knowledge base with four tabs: Info (read your website, company and offer, FAQs, objections, goal, booking link, proof points, never say), Writing style (learn from your last 50 messages, tone, length, do and don't), Replies (AI assistant on or off, which replies, Slack), Test replies (a practice chat).

**Peers Leads:** the same four tabs, plus **Profiles** (which knowledge base each LinkedIn account uses) and the **Do-not-contact list**. "Read website" and "Learn my style" use Ollama running on this PC, so there are no AI credits to buy. In **Test replies** you type as a pretend lead (or press "What does it cost?", "Not interested"…) and see how the AI would answer and how it sorted the reply.

![Knowledge base](screenshots/02-knowledge-base.png)

## Step 4. Describe your ideal customer (ICP)

**QuickLead:** AI scores each prospect 0–100 against your ideal customer; campaigns can skip low scores.

**Peers Leads:** Settings → **Ideal customer (ICP)**: job titles (owner, founder, CEO, CFO, managing director, director…), seniority, industries, locations, company sizes, and words that rule someone out (student, intern, open to work, recruiter). Every contact gets a score; "Re-score all contacts" applies changes. Campaigns can skip anyone below a minimum score.

![ICP](screenshots/17-settings-icp.png)

## Step 5. Import prospects (Contacts)

**QuickLead:** Contacts with lists, search, filters, blocked, export, and Import from Sales Navigator, LinkedIn search or CSV.

**Peers Leads:** Contacts → **Import**: paste a LinkedIn or Sales Navigator search URL (the browser account collects the results in Live mode; in Simulation it creates realistic sample people), paste profile links, upload a CSV and map its columns, or add one person by hand. Pick a list and tags. The table has lists on the left, search, filters (ICP score, tag, status), column chooser, bulk actions (add to campaign, tag, move, block, find email, do-not-contact) and CSV export. Clicking a name opens the full profile with its timeline.

![Contacts](screenshots/03-contacts.png)

**Connections** lists your 1st-degree connections and pending invitations (withdraw them here), with "Sync connections" for real accounts.

![Connections](screenshots/04-connections.png)

## Step 6. Create a campaign

**QuickLead:** Campaigns with tabs Drafted / Running / Paused / Archived / Completed and six types: Warm up, Invitation, Send message, InMail, Email finder, Sequence.

**Peers Leads:** the same tabs and the same six types (**Create campaign**). Each type starts with a ready-made sequence you can change.

![Campaigns](screenshots/05-campaigns.png)

The builder has the same steps as QuickLead's, plus a separate Leads step:

1. **Channels**: LinkedIn only, LinkedIn + email, or email only, and the name.
2. **Leads**: pick a list, a minimum ICP score and connection status; shows how many match and warns about people already in another campaign.
3. **Sequence**: visit profile, follow, like a post, send invitation (300-character note with a counter), message, InMail, email, withdraw, each with a wait. The invitation step splits into **If accepted** and **If not accepted** branches. Each message can use variables like `{first_name}` `{company}`, a template, spintax `{Hi|Hello}`, an A/B variant, a live preview, or "Let AI write it for each person".
4. **Sending**: the LinkedIn account, sending days and hours, stop when someone replies, skip people another campaign already reached.
5. **Review & launch**: a summary of leads, steps and sender. In Simulation mode it says nothing will be sent.

![Sequence builder](screenshots/06-builder-sequence.png)

## Step 7. Watch it run

**QuickLead:** campaign stats: prospects, acceptance rate, reply rate, per-lead progress.

**Peers Leads:** the campaign page shows leads, profile visits, invitations, acceptance, messages and replies, a daily activity chart, lead status (queued, in progress, waiting for acceptance, replied, completed, skipped), A/B results, and tabs for every lead's current step, the activity log and the sequence. Pause, resume, edit or duplicate from the top.

The engine runs every minute. It only acts inside working hours, never goes over the daily limits, waits a random 2–6 minutes between actions, skips anyone on the do-not-contact list, and stops a lead's sequence as soon as they reply. "Run engine now" in the header runs it straight away.

![Campaign stats](screenshots/07-campaign-stats.png)

## Step 8. Handle replies in one inbox

**QuickLead:** Inbox with LinkedIn / Email / Replies to approve, Inbox / Archived, All / Unread / Needs your reply / Waiting for their reply, filters by status, campaign, tags and "assigned to me". The AI sorts each reply and drafts an answer; nothing is sent until you approve.

**Peers Leads:** the same tabs and filters. Each reply is sorted (interested, question, objection, conversation, not interested, out of office, needs your answer), interested leads are marked hot, and the AI draft appears under the conversation: **Approve & send**, edit it first, **Rewrite**, or **Discard**. You can also write your own reply, tag, assign to a teammate, set the pipeline stage and lead status, set a reminder or schedule a message, or archive. In Simulation mode "Test: pretend they replied" lets you try any kind of reply.

![Replies to approve](screenshots/09-replies-to-approve.png)

## Step 9. Pipeline and reminders

**QuickLead:** pipeline boards with stages you drag conversations between, and a Reminder / Scheduler page.

**Peers Leads:** **Pipeline** has boards with your own coloured stages (default: New reply, Interested, Meeting booked, Proposal sent, Won, Lost). New replies land in "New reply" automatically; dragging to Interested, Meeting, Won or Lost also updates the lead status. **Reminders** lists follow-ups and scheduled messages; out-of-office replies create one automatically, and scheduled messages are sent by the engine at the set time.

![Pipeline](screenshots/10-pipeline.png)

![Reminders](screenshots/11-reminders.png)

## Step 10. Social signals

**QuickLead:** add a keyword, hashtag or profile; it captures post creators, likers and commenters as warm leads.

**Peers Leads:** the same: add a signal (keyword, hashtag, profile or a single post), choose who to capture, and see people captured, authors, reactions and comments. Captured people go into their own contact list; tick them and **Add to a campaign**.

![Social signals](screenshots/12-social-signals.png)

## Step 11. Email accounts

**QuickLead:** mailboxes (Gmail, Outlook, SMTP), warm-up from 5 emails a day over about 3 weeks, domain health, do-not-contact list.

**Peers Leads:** the same three tabs. Add a Gmail / Outlook / SMTP mailbox with an app password (stored encrypted), send a test email, keep warm-up on, and check MX, SPF and DMARC under Domain health.

![Email accounts](screenshots/14-email-accounts.png)

## Step 12. Settings and integrations

**QuickLead:** profile and appearance, workspaces, team and access (owner, admin, member), templates library, integrations (HubSpot, Zoho, Slack, webhooks) and an MCP server.

**Peers Leads:** Settings has Profile (and light/dark/system), Workspaces, Team and access with the permission table, **Templates** (your own plus a read-only library with "Use as a starting point"), ICP, **Safety and sending** (Simulation or Live mode, pause all sending, fast simulation, default limits), AI assistant (Ollama status and model) and API tokens. Integrations has Slack, HubSpot and a webhook (for n8n, Zapier or Make); Zoho is planned. Instead of an MCP server, everything is available through our REST API with a personal token.

![Safety](screenshots/15-settings-safety.png)

![Templates](screenshots/16-settings-templates.png)

![Integrations](screenshots/18-integrations.png)

---

## What is different on purpose

| | QuickLead | Peers Leads |
|---|---|---|
| Where it runs | Their cloud | This PC, our own PostgreSQL database |
| Default | Live from the start | **Simulation mode**; owner must type "SEND FOR REAL" for Live |
| LinkedIn connection | Their cloud browser | Your own Chrome profile on this PC, you sign in yourself |
| AI | Their AI, paid credits | Local Ollama, no cost, nothing leaves the PC |
| Billing, seats, credits | Yes | None (internal tool, one company) |
| Email finder | Their data | Pattern guess + mail-server check |
| MCP server | Yes | REST API with tokens |
| Look and wording | QuickLead brand | Own design ("Peers Leads", teal) and own text |

## Try the whole flow in 10 minutes (Simulation)

1. LinkedIn accounts → Add account → Simulated.
2. Knowledge base → Read website (peersglobal or your site) → check the fields → Save.
3. Contacts → Import → paste any LinkedIn search URL → Import (creates sample business owners).
4. Campaigns → Create campaign → Sequence → Continue through the steps → Launch.
5. Watch the campaign page: visits and invitations start within a minute; with fast simulation, acceptances and replies arrive within a few minutes.
6. Inbox → Replies to approve → approve or edit the AI drafts.
7. Drag a lead to "Meeting booked" in Pipeline and see Home update.
