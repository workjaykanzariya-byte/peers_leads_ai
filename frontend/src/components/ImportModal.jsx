import { useEffect, useState } from 'react'
import { Search, Link2, FileSpreadsheet, UserPlus, Info } from 'lucide-react'
import { get, post, parseCsv } from '../lib/api'
import { Modal, Segmented, Spinner, useToast } from './ui'

const FIELDS = ['first_name', 'last_name', 'job_title', 'headline', 'company', 'industry', 'location', 'company_size', 'linkedin_url', 'email', 'phone', 'website', 'tags']
const GUESS = {
  first_name: ['first name', 'firstname', 'first'], last_name: ['last name', 'lastname', 'surname', 'last'], job_title: ['title', 'job title', 'position', 'designation', 'role'],
  headline: ['headline'], company: ['company', 'organization', 'company name', 'organisation'], industry: ['industry'], location: ['location', 'city', 'country'],
  company_size: ['company size', 'employees', 'size'], linkedin_url: ['linkedin', 'linkedin url', 'profile url', 'url', 'profile'], email: ['email', 'e-mail', 'email address'],
  phone: ['phone', 'mobile'], website: ['website', 'domain'], tags: ['tags', 'tag'],
}

export default function ImportModal({ open, onClose, onDone, defaultListId }) {
  const toast = useToast()
  const [mode, setMode] = useState('search')
  const [lists, setLists] = useState([])
  const [accounts, setAccounts] = useState([])
  const [listId, setListId] = useState(defaultListId || '')
  const [newList, setNewList] = useState('')
  const [searchUrl, setSearchUrl] = useState('')
  const [limit, setLimit] = useState(25)
  const [accountId, setAccountId] = useState('')
  const [urls, setUrls] = useState('')
  const [csv, setCsv] = useState(null)
  const [map, setMap] = useState({})
  const [manual, setManual] = useState({ first_name: '', last_name: '', job_title: '', company: '', linkedin_url: '', email: '', location: '' })
  const [tags, setTags] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    get('/lists?kind=contacts').then(setLists)
    get('/linkedin-accounts').then((a) => { setAccounts(a); if (a[0]) setAccountId(a[0].id) })
    setListId(defaultListId || '')
  }, [open, defaultListId])

  const onFile = async (file) => {
    const parsed = parseCsv(await file.text())
    setCsv({ name: file.name, ...parsed })
    const m = {}
    for (const f of FIELDS) {
      const h = parsed.headers.find((x) => GUESS[f].includes(x.toLowerCase().trim()))
      if (h) m[f] = h
    }
    setMap(m)
    if (!newList && !listId) setNewList(file.name.replace(/\.csv$/i, ''))
  }

  const submit = async () => {
    setBusy(true)
    try {
      const body = { mode, list_id: listId || null, new_list_name: !listId ? newList || null : null, tags: tags.split(',').map((t) => t.trim()).filter(Boolean) }
      if (mode === 'search') Object.assign(body, { search_url: searchUrl, limit: Number(limit), account_id: accountId })
      if (mode === 'urls') body.urls = urls
      if (mode === 'csv') body.rows = csv.rows.map((r) => Object.fromEntries(Object.entries(map).filter(([, h]) => h).map(([f, h]) => [f, r[h]])))
      if (mode === 'manual') { body.mode = 'manual'; body.rows = [manual] }
      const r = await post('/contacts/import', body)
      if (r.background) toast('Searching LinkedIn with your account. The people appear in Contacts in 1–3 minutes.', 'info')
      else toast(`Imported ${r.imported} contacts${r.on_dnc ? ` (${r.on_dnc} on do-not-contact list)` : ''}${r.simulated ? ' · sample profiles (simulated account)' : ''}`)
      onDone?.(r)
      onClose()
    } catch (e) { toast(e.message, 'error') } finally { setBusy(false) }
  }

  const valid = (mode === 'search' && searchUrl.includes('linkedin.com')) || (mode === 'urls' && urls.includes('linkedin.com')) || (mode === 'csv' && csv?.rows.length) || (mode === 'manual' && manual.first_name)

  return (
    <Modal open={open} onClose={onClose} size="lg" title="Import leads" subtitle="Bring prospects in from LinkedIn, Sales Navigator, profile links or a spreadsheet."
      footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!valid || busy} onClick={submit}>{busy && <Spinner />}Import</button></>}>
      <Segmented value={mode} onChange={setMode} options={[{ value: 'search', label: 'LinkedIn / Sales Navigator search' }, { value: 'urls', label: 'Profile links' }, { value: 'csv', label: 'CSV file' }, { value: 'manual', label: 'Add one' }]} />

      <div className="mt-5 space-y-4">
        {mode === 'search' && (
          <>
            <div>
              <label className="label flex items-center gap-1"><Search className="h-3.5 w-3.5" />Search URL</label>
              <input className="input" placeholder="https://www.linkedin.com/search/results/people/?keywords=founder%20ceo" value={searchUrl} onChange={(e) => setSearchUrl(e.target.value)} />
              <p className="hint">Run a people search on LinkedIn (for example: title "Owner OR CEO OR CFO", location India) or in Sales Navigator, then paste the address here.</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">Import using</label><select className="input" value={accountId} onChange={(e) => setAccountId(e.target.value)}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
              <div><label className="label">How many profiles</label><input type="number" min={1} max={1000} className="input" value={limit} onChange={(e) => setLimit(e.target.value)} /></div>
            </div>
            <div className="flex gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-900/20 dark:text-amber-200"><Info className="h-4 w-4 shrink-0" />In Simulation mode this creates clearly marked sample profiles so you can test. With Live mode and a browser-connected account, Peers Leads reads the real search results page by page.</div>
          </>
        )}
        {mode === 'urls' && (
          <div>
            <label className="label flex items-center gap-1"><Link2 className="h-3.5 w-3.5" />LinkedIn profile links</label>
            <textarea className="input min-h-36 font-mono text-xs" placeholder={'https://www.linkedin.com/in/someone/\nhttps://www.linkedin.com/in/another-person/'} value={urls} onChange={(e) => setUrls(e.target.value)} />
            <p className="hint">One per line. Names are read from the link; details fill in when the profile is visited.</p>
          </div>
        )}
        {mode === 'csv' && (
          <div>
            <label className="label flex items-center gap-1"><FileSpreadsheet className="h-3.5 w-3.5" />CSV file</label>
            <input type="file" accept=".csv,text/csv" className="input" onChange={(e) => e.target.files[0] && onFile(e.target.files[0])} />
            {csv && (
              <div className="mt-3">
                <p className="mb-2 text-sm"><b>{csv.rows.length}</b> rows in {csv.name}. Match your columns:</p>
                <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
                  {FIELDS.map((f) => (
                    <div key={f}>
                      <label className="label">{f.replace(/_/g, ' ')}</label>
                      <select className="input py-1.5 text-xs" value={map[f] || ''} onChange={(e) => setMap({ ...map, [f]: e.target.value })}>
                        <option value="">— skip —</option>{csv.headers.map((h) => <option key={h}>{h}</option>)}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
        {mode === 'manual' && (
          <div className="grid grid-cols-2 gap-3">
            {Object.keys(manual).map((k) => (
              <div key={k}><label className="label">{k.replace(/_/g, ' ')}</label><input className="input" value={manual[k]} onChange={(e) => setManual({ ...manual, [k]: e.target.value })} /></div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 dark:border-ink-800">
          <div>
            <label className="label">Add to list</label>
            <select className="input" value={listId} onChange={(e) => setListId(e.target.value)}>
              <option value="">+ New list</option>{lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
            {!listId && <input className="input mt-2" placeholder="New list name" value={newList} onChange={(e) => setNewList(e.target.value)} />}
          </div>
          <div><label className="label flex items-center gap-1"><UserPlus className="h-3.5 w-3.5" />Tags for these contacts</label><input className="input" placeholder="e.g. founders, ahmedabad" value={tags} onChange={(e) => setTags(e.target.value)} /></div>
        </div>
      </div>
    </Modal>
  )
}
