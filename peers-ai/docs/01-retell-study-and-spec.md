# Peers AI: study of Retell AI and build spec

Peers AI is our own AI voice and chat agent tool, built inside the Peers Leads project as a separate app.
It follows the features and flows of Retell AI (dashboard.retellai.com), studied on 15 Dec 2026 in jay's account (read-only).
It uses our own design, branding (the Peers Leads logo, teal) and wording, as we did for Peers Leads.

## 1. What Retell AI has (studied screen by screen)

| Area | What it does |
|---|---|
| Home (AI builder) | Chat assistant. You give a website; it reads the site, asks what the agent should do on calls (lead qualification, support/FAQ, outreach, receptionist, other), then builds the agent: prompt, greeting, post-call fields, language and time zone. |
| Agents | List with folders, search, import, "Create an Agent" (Voice or Chat). Create dialog: type (Single prompt, Conversational flow), templates by category (Receptionist, Outbound sales, Appointment booking, Lead qualification, Support, Back-office, Debt collection, IVR, Translation), Build from scratch, Generate from prompt. Columns: name, type, voice, phone, edited. |
| Agent editor | Header: name, environment tag, versions, Test, Build with AI, Publish. Cost, latency and token estimates. Model picker (many LLMs) + LLM settings (temperature, fallback model, colloquial rewrite). Voice picker (gender/accent filters, preview, voice clone, custom providers). Language. Agent Handbook (ready-made prompt add-ons: conversational tone, support tone, filler words, empathy, echo verification, AI disclosure, and more). Prompt editor. Welcome message: AI speaks first (custom or dynamic) or user speaks first, pause before speaking. |
| Agent settings | Functions (end call, call transfer, agent transfer, press digit, in-call SMS, extract variable, code, custom function, CRM integrations). Knowledge base and contact memory. Speech (background sound, response wait, interruption sensitivity, reminder message frequency, pronunciation). Transcription (denoising, speed vs accuracy, vocabulary, boosted keywords). Call (voicemail detection, call-screen handling, IVR hang-up, keypad input with timeout/termination key/digit limit, end on silence, max duration, ring duration). Security (data storage, PII redaction, guardrails, do-not-call handling, secure URLs, fallback voice, default dynamic variables). Post-call extraction (summary, success, sentiment + custom fields). Post-call memory. Webhook (URL, timeout, events). MCPs. |
| Test panel | Manual test (audio web call or chat) with variables and mocks; simulation tests. |
| Workflow tab | Visual map: dial in/out, pre-call functions, agent, knowledge base, webhook, post-call extraction, memory, post-call functions. |
| Knowledge base | KBs with documents: web pages, file upload (50 MB), text; Drive/OneDrive/Notion integrations. |
| Phone numbers | Buy a number or import via SIP trunking (number, termination URI, SIP user/password, nickname). Columns: nickname, inbound/outbound agent, campaign, add-ons, spam status, SMS agents. |
| Dialer | Outbound campaigns: standard (pick contacts or upload CSV) or auto-enroll (rules). Retries, follow-ups, caller ID. |
| Call history | Table (time, duration, channel, cost, call ID, end reason, status, sentiment, from, to, direction, outcome, latency) with date range and filters. Detail drawer: recording, transcript, analysis (successful, status, sentiment, disconnection reason, latency), custom fields, summary, contact info. |
| Chat history | Same for chat agents. |
| Contacts | Phone, names, tags, contact ID, conversations, do-not-call, external ID; CRM sync. |
| Analytics | Call and chat dashboards: counts, duration, latency, concurrency, success, disconnection reason, sentiment, inbound/outbound, pick-up, transfer and voicemail rates; date range, filters, breakdown, add chart. |
| Live monitoring | Ongoing calls. |
| Quality assurance | AI scoring of calls (score, resolution rate, issues). |
| Settings | Billing, limits (concurrency), reliability, API keys, webhooks, workspace (users, roles, notifications), compliance (DNC). Account: profile, MFA. |

## 2. How Peers AI is built

- Folder: `peers-ai/` inside the Peers Leads project. Nothing in Peers Leads changes, except a small app switcher button in its header.
- `peers-ai/backend`: Laravel 12 API on port 8811. It uses the same Postgres database as Peers Leads, but only its own tables (all start with `ai_`, own migration table `ai_migrations`). It reads the shared `users`, `workspaces` and login tokens, so one login works in both apps.
- `peers-ai/frontend`: React + Vite + Tailwind on port 5181, same look as Peers Leads.
- `peers-ai/voice`: Node service for real phone calls (provider media stream ↔ speech-to-text ↔ agent brain ↔ text-to-speech). Needs a calling provider account.
- App switcher: grid button at the top right of both apps (Zoho-style), showing Peers Leads and Peers AI. Switching keeps you signed in.

### The agent brain (our own LLM layer)
- Providers: local Ollama (free, runs on this PC: qwen3, llama3.2) by default, plus any OpenAI-compatible API (Groq and Gemini have free tiers; OpenAI, OpenRouter) when a key is added in Settings.
- Website → agent: we read the site (home page plus linked pages on the same domain), save it as a knowledge base, and the AI writes the prompt, greeting and post-call fields.
- Knowledge base answers: documents are split into chunks; the best chunks for each caller question are added to the prompt (embeddings with Ollama qwen3-embedding, keyword match as fallback).
- Post-call analysis: summary, successful yes/no, sentiment, custom fields, all done by the AI after each call.

### Testing without a phone number
- Web call in the browser: Chrome speech recognition (free) → agent brain → browser voice. Transcript, analysis and history are saved like a real call.
- Chat test: type to the agent.

### Real phone numbers
Needs a provider account (see section 4). Numbers are added in Phone numbers (provider number or SIP trunk) and given an inbound and an outbound agent.

## 3. Build phases
1. Backend tables, login, agents CRUD, editor settings, knowledge base, AI builder, chat + web call test, call history and analysis.
2. Phone numbers, contacts, dialer campaigns, analytics, live monitoring, QA, settings, API keys, webhooks.
3. Voice service for real phone calls once a provider is chosen.

## 4. What jay needs to sign up for (for real phone calls)
- A calling provider with Indian numbers and audio streaming: Exotel, Plivo or Twilio.
- Speech-to-text: Deepgram ($200 free credit) or Sarvam AI (Indian languages).
- Text-to-speech: ElevenLabs, Cartesia, Deepgram Aura or Sarvam AI.
- Optional faster AI brain: Groq or Gemini free-tier key.
Rates change; check each provider's own pricing page before choosing.
