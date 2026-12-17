# Peers Leads

Internal LinkedIn outreach tool for Peers Global: connect LinkedIn accounts, import and score prospects (business owners, CEOs, CFOs…), run safe sequences of visits, invitations, messages and follow-ups, and handle every reply in one inbox with AI drafts you approve. Built on the same workflow as QuickLead, with our own design.

- `docs/01-quicklead-study-and-spec.md`: what QuickLead does and how each part maps to Peers Leads
- `docs/02-walkthrough-quicklead-vs-peers-leads.md`: step-by-step walkthrough with screenshots

## Start and stop

Double-click **`start.bat`** (or run `start.ps1`). It starts, each in a minimized window:

| Part | Where |
|------|-------|
| Database (PostgreSQL 18, own cluster) | port **5434**, data in `database/pgdata` |
| API (Laravel 12) | http://127.0.0.1:8810 |
| Scheduler (campaign engine, every minute) | `php artisan schedule:work` |
| App (React + Vite) | **http://127.0.0.1:5180** |

Double-click **`stop.bat`** to stop everything.

The first time you open the app it asks you to create the **owner** account. The owner can add teammates in Settings → Team and access.

## Safety

- **Simulation mode is on by default.** Nothing is sent to LinkedIn. Acceptances and replies are simulated so you can test campaigns, limits, the inbox and the AI. "Fast simulation" makes one campaign day pass in about 15 seconds.
- **Live mode** (Settings → Safety) can only be switched on by the owner, who must type `SEND FOR REAL`. Only accounts added as **Real browser** then act on LinkedIn.
- Automating LinkedIn breaks LinkedIn's User Agreement and can get an account restricted. Defaults are conservative: 20 invitations a day (cap 35), 40 messages (cap 80), 60 visits (cap 120), Mon–Fri 09:00–18:00, random 2–6 minute gaps, pending invites withdrawn after 21 days.

## Real browser accounts (Live mode)

`automation/linkedin.mjs` drives your installed Google Chrome (or Microsoft Edge) through Playwright, with one saved browser profile per LinkedIn account in `automation/sessions/`.

1. LinkedIn accounts → Add account → **Real browser**.
2. Open the account's settings → Connection → **Open sign-in window**, and sign in to LinkedIn yourself. Peers Leads never sees or stores your password.
3. Press **Check session**. The account shows Connected.
4. Turn on Live mode only when you are ready. LinkedIn changes its pages often; if an action keeps failing, the selectors in `automation/linkedin.mjs` need updating.

## AI

Reply sorting, reply drafts, AI-written messages, website reading and writing-style learning use **Ollama on this PC** (`http://127.0.0.1:11434`, model `llama3.2` by default; change it in Settings → AI assistant). Nothing goes to an outside AI service. If Ollama is off, built-in rules and templates are used instead.

## Development

```powershell
cd backend; php artisan migrate        # database schema
cd backend; php artisan leads:tick     # run the engine once
cd backend; php artisan leads:qa       # create the automated-test admin (credentials in backend/.qa-credentials)
cd backend; php artisan leads:qa --disable
python scripts/api_smoke_test.py       # 40 end-to-end API checks (uses the QA account)
node scripts/screenshots.mjs           # refresh docs/screenshots
cd frontend; npm run build             # production build
```

Secrets live only in the git-ignored `backend/.env` and `database/.pg-*-password` files.

Stack: React 19 + Vite + Tailwind 4 (frontend), Laravel 12 + Sanctum (API, PHP 8.2 from XAMPP), PostgreSQL 18, Playwright (Live-mode driver), Ollama (AI).
