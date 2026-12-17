import { useEffect, useState } from 'react'
import { Globe as Chrome, Copy, Download, KeyRound, Puzzle } from 'lucide-react'
import { get, post, put } from '../lib/api'
import { Badge, PageHeader, useAction, useToast } from '../components/ui'

const STEPS = [
  ['Download', 'Click "Download extension" and unzip the file. You get a folder called peers-leads-extension.'],
  ['Open Chrome extensions', 'Type chrome://extensions in the address bar and turn on "Developer mode" (top right).'],
  ['Load it', 'Click "Load unpacked" and pick the peers-leads-extension folder. Pin the teal Peers Leads icon.'],
  ['Connect', 'Click "Create extension key" below, then click the Peers Leads icon in Chrome and paste the key.'],
  ['Use it', 'Open any LinkedIn profile and click the icon. The side panel shows the person, "Get email & phone" and "Save to Peers Leads".'],
]

export default function ChromeExtension() {
  const toast = useToast()
  const [run, busy] = useAction()
  const [key, setKey] = useState('')
  const [enrich, setEnrich] = useState({ provider: '', key: '' })
  const [status, setStatus] = useState(null)

  useEffect(() => { get('/extension/settings').then((s) => { setStatus(s); setEnrich({ provider: s.provider || '', key: '' }) }) }, [])

  const createKey = () => run(async () => {
    const r = await post('/me/tokens', { name: 'Chrome extension ' + new Date().toLocaleDateString() })
    setKey(r.token)
  }, 'Key created')

  const saveEnrich = () => run(async () => {
    const s = await put('/extension/settings', enrich)
    setStatus(s); setEnrich({ provider: s.provider || '', key: '' })
  }, 'Saved')

  return (
    <div className="space-y-5">
      <PageHeader title="Chrome extension" subtitle="See a LinkedIn profile's details, email and phone in a side panel and save them to Peers Leads in one click." icon={Puzzle}
        actions={<a className="btn-primary" href="/api/extension/download"><Download className="h-4 w-4" />Download extension</a>} />

      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <div className="card p-5">
          <h3 className="mb-3 flex items-center gap-2 font-bold"><Chrome className="h-4 w-4" />Install in 5 steps</h3>
          <ol className="space-y-3">
            {STEPS.map(([t, d], i) => (
              <li key={t} className="flex gap-3">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-600 text-xs font-bold text-white">{i + 1}</span>
                <div><b className="text-sm">{t}</b><p className="text-sm text-slate-600 dark:text-slate-400">{d}</p></div>
              </li>
            ))}
          </ol>
        </div>

        <div className="space-y-5">
          <div className="card p-5">
            <h3 className="mb-1 flex items-center gap-2 font-bold"><KeyRound className="h-4 w-4" />Extension key</h3>
            <p className="mb-3 text-sm text-slate-600 dark:text-slate-400">The key lets the extension save to your Peers Leads. Keep it to yourself. You can remove keys under Profile &amp; settings.</p>
            {key ? (
              <div className="space-y-2">
                <div className="flex gap-2"><input className="input font-mono text-xs" readOnly value={key} onFocus={(e) => e.target.select()} />
                  <button className="btn-secondary" onClick={() => { navigator.clipboard.writeText(key); toast('Copied') }}><Copy className="h-4 w-4" /></button></div>
                <p className="text-xs text-amber-700">Copy it now. It is shown only once.</p>
                <p className="text-xs text-slate-500">Peers Leads address for the extension: <code>{["127.0.0.1", "localhost"].includes(window.location.hostname) ? "http://127.0.0.1:8810" : window.location.origin}</code></p>
              </div>
            ) : <button className="btn-primary" disabled={busy} onClick={createKey}>Create extension key</button>}
          </div>

          <div className="card p-5">
            <h3 className="mb-1 font-bold">Where emails and phones come from</h3>
            <ul className="mb-3 list-disc space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-400">
              <li><b>LinkedIn Contact info</b>: free. Your 1st-degree connections often share an email there, sometimes a phone. Other people usually don't.</li>
              <li><b>Guessed work email</b>: free. Built from name + company website (e.g. jay.k@company.com), only if the company's mail server exists. Check before you send.</li>
              <li><b>Lookup service</b> (paid, optional): this is how Lusha does it, from its own database of contacts. Paste a key below and "Get email &amp; phone" asks that service:
                <ul className="mt-1 list-[circle] space-y-0.5 pl-5">
                  <li><b>Lusha API</b>: email and mobile. Needs a Lusha plan with API access; about 1 credit per email and 5 per phone.</li>
                  <li><b>Apollo</b>: email (phones need extra setup on their side). Has a free tier with monthly credits.</li>
                  <li><b>Hunter</b>: work email only, from the company website. Free tier of about 25 searches a month.</li>
                </ul>
              </li>
            </ul>
            <div className="grid gap-2 sm:grid-cols-[140px_1fr]">
              <select className="input" value={enrich.provider} onChange={(e) => setEnrich({ ...enrich, provider: e.target.value })}>
                <option value="">None</option><option value="lusha">Lusha API</option><option value="apollo">Apollo</option><option value="hunter">Hunter</option>
              </select>
              <input className="input" type="password" placeholder={status?.has_key ? 'Key saved. Type to replace' : 'API key'} value={enrich.key} onChange={(e) => setEnrich({ ...enrich, key: e.target.value })} />
            </div>
            <div className="mt-2 flex items-center gap-2">
              <button className="btn-secondary btn-sm" disabled={busy} onClick={saveEnrich}>Save provider</button>
              {status?.enabled ? <Badge color="teal">{status.provider} is on</Badge> : <Badge>Off</Badge>}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
