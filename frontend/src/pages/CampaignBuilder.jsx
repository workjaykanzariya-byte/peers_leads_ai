import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Mail, Check, ChevronRight, ChevronLeft, Users, Rocket, Save, AlertTriangle, ShieldCheck, Search, List } from 'lucide-react'
import { Linkedin } from '../components/icons'
import { get, post, put, qs } from '../lib/api'
import { Loading, Select, Spinner, Toggle, cx, useToast } from '../components/ui'
import { StepList, STEP_TYPES } from '../components/SequenceEditor'
import { CAMPAIGN_TYPES } from './Campaigns'

const STEPS = [
  { key: 'channels', title: 'Channels', sub: 'LinkedIn, email or both' },
  { key: 'leads', title: 'Leads', sub: 'Who to reach' },
  { key: 'sequence', title: 'Sequence', sub: 'Steps and messages' },
  { key: 'sending', title: 'Sending', sub: 'Account, days and hours' },
  { key: 'review', title: 'Review & launch', sub: 'Check, then start' },
]
const DAYS = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [7, 'Sun']]

function countSteps(steps) {
  return steps.reduce((n, s) => n + 1 + countSteps(s.accepted || []) + countSteps(s.not_accepted || []), 0)
}
function flatten(steps, prefix = '') {
  return steps.flatMap((s, i) => [{ ...s, label: `${prefix}${i + 1}` }, ...flatten(s.accepted || [], `${prefix}${i + 1}✓.`), ...flatten(s.not_accepted || [], `${prefix}${i + 1}✗.`)])
}

// LinkedIn country ids for the people search ("geoUrn"), by ISO code. India is the default.
// Countries not listed here, and every city, get their LinkedIn id looked up the first time they're searched.
export const LINKEDIN_GEO = {
  IN: '102713980', US: '103644278', GB: '101165590', CA: '101174742', AU: '101452733', AE: '104305776', SA: '100459316', QA: '104170880',
  KW: '103239229', OM: '103619019', BH: '100425729', SG: '102454443', MY: '106808692', DE: '101282230', FR: '105015875', NL: '102890719',
  IE: '104738515', NZ: '105490917', ZA: '104035573', IT: '103350119', ES: '105646813', CH: '106693272', SE: '105117694', JP: '101355337',
  HK: '103291313', ID: '102478259', PH: '103121230', BD: '106215326', NP: '104630404', LK: '100446352', KE: '100710459', NG: '105365761',
  EG: '106155005', BR: '106057199', MX: '103323778',
}
const ISO_BY_GEO = Object.fromEntries(Object.entries(LINKEDIN_GEO).map(([k, v]) => [v, k]))

/** Every country, then that country's cities (loaded when the country is picked). */
function LocationPicker({ ls, setLs }) {
  const [countries, setCountries] = useState([])
  const [cities, setCities] = useState([])
  const code = ls.country === 'any' ? 'any' : (ls.country_code || ISO_BY_GEO[ls.country] || 'IN')
  useEffect(() => { fetch('/geo/countries.json').then((r) => r.json()).then(setCountries).catch(() => {}) }, [])
  useEffect(() => {
    setCities([])
    if (code !== 'any') fetch(`/geo/cities/${code}.json`).then((r) => r.json()).then(setCities).catch(() => {})
  }, [code])
  const cityVal = ls.city ? [ls.city, ls.city_state || ''].join('|') : ''
  return (<>
    <div><label className="label">Country</label>
      <Select className="input" value={code} onChange={(e) => {
        const v = e.target.value
        if (v === 'any') return setLs({ country: 'any', country_code: 'any', country_name: '', city: '', city_state: '', city_geo: '' })
        const n = countries.find((x) => x.code === v)?.name || v
        setLs({ country: LINKEDIN_GEO[v] || '', country_code: v, country_name: n, city: '', city_state: '', city_geo: '' })
      }}>
        <option value="any">Any country</option>
        {(countries.length ? countries : [{ code: 'IN', name: 'India' }]).map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}
      </Select>
      <p className="mt-1 text-xs text-slate-500">India if you don't pick one.</p></div>
    <div><label className="label">City</label>
      <Select className="input" custom disabled={code === 'any'} value={cityVal} placeholder="Type a city…" onChange={(e) => {
        const [city, state = ''] = String(e.target.value).split('|')
        setLs({ city: city || '', city_state: state, city_geo: '' })
      }}>
        <option value="">Any city</option>
        {cityVal && !cities.some(([n, st]) => `${n}|${st}` === cityVal) && <option value={cityVal}>{ls.city}</option>}
        {cities.map(([n, st]) => <option key={n + st} value={`${n}|${st}`}>{st ? `${n}, ${st}` : n}</option>)}
      </Select>
      <p className="mt-1 text-xs text-slate-500">{code === 'any' ? 'Pick a country first.' : 'Leave on Any city for the whole country.'}</p></div>
  </>)
}

export default function CampaignBuilder() {
  const { type: newType, id } = useParams()
  const nav = useNavigate()
  const toast = useToast()
  const [step, setStep] = useState(0)
  const [c, setC] = useState(null)
  const [accounts, setAccounts] = useState([])
  const [mailboxes, setMailboxes] = useState([])
  const [lists, setLists] = useState([])
  const [leadSel, setLeadSel] = useState({ list_id: '', min_icp: '', connection_status: '' })
  const [leadPreview, setLeadPreview] = useState(null)
  const [dups, setDups] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    (async () => {
      const [acc, mb, ls] = await Promise.all([get('/linkedin-accounts'), get('/email-accounts'), get('/lists')])
      setAccounts(acc); setMailboxes(mb); setLists(ls)
      if (id) {
        const camp = await get(`/campaigns/${id}`)
        setC(camp)
        // A saved campaign opens on the step that still needs work, or straight on Review & launch.
        const hasLeads = camp.stats?.leads || (camp.settings?.lead_search?.enabled && String(camp.settings.lead_search.keywords || '').trim())
        const want = new URLSearchParams(location.search).get('step')
        setStep(want != null ? Number(want) : !camp.linkedin_account_id ? 0 : !hasLeads ? 1 : !(camp.steps || []).length ? 2 : STEPS.length - 1)
      } else {
        const presets = await get('/campaigns/presets')
        const t = CAMPAIGN_TYPES.find((x) => x.type === newType)
        setC({
          name: `${t?.title || 'Campaign'} ${new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`,
          type: newType, channels: 'linkedin', steps: presets[newType] || [], status: 'draft',
          linkedin_account_id: acc.find((a) => a.status === 'connected')?.id || acc[0]?.id || null,
          schedule: { days: [1, 2, 3, 4, 5, 6, 7], start: '00:00', end: '23:59' },
          settings: { stop_on_reply: true, skip_already_contacted: true, lead_search: { enabled: newType !== 'email_finder', keywords: '', country: '102713980', network: newType === 'message' ? ['F'] : ['S', 'O'], max_leads: 0, per_run: 10 } },
          min_icp_score: null, stats: { leads: 0 },
        })
        setLeadSel((s) => ({ ...s, connection_status: newType === 'message' ? 'connected' : newType === 'invitation' || newType === 'sequence' ? 'none' : '' }))
      }
    })()
  }, [id, newType])

  const leadQuery = useMemo(() => ({ ...leadSel, per_page: 5 }), [leadSel])
  useEffect(() => {
    if (step !== 1) return
    get(`/contacts${qs(leadQuery)}`).then(setLeadPreview)
  }, [leadQuery, step])

  if (!c) return <Loading />
  const set = (patch) => setC({ ...c, ...patch })
  const account = accounts.find((a) => a.id === Number(c.linkedin_account_id))

  const save = async () => {
    const body = { name: c.name, type: c.type, channels: c.channels, linkedin_account_id: c.linkedin_account_id || null, email_account_id: c.email_account_id || null, steps: c.steps, schedule: c.schedule, settings: c.settings, min_icp_score: c.min_icp_score || null }
    const saved = c.id ? await put(`/campaigns/${c.id}`, body) : await post('/campaigns', body)
    setC((prev) => ({ ...prev, ...saved }))
    if (!c.id) window.history.replaceState(null, '', `/campaigns/${saved.id}/edit`)
    return saved
  }

  const next = async () => {
    setBusy(true)
    try {
      if (STEPS[step].key === 'channels' && !c.name.trim()) throw new Error('Give the campaign a name')
      if (STEPS[step].key === 'leads' && c.settings?.lead_search?.enabled && !String(c.settings.lead_search.keywords || '').trim()) throw new Error('Type what to search LinkedIn for, e.g. "Laravel developer"')
      if (STEPS[step].key === 'sequence' && countSteps(c.steps) === 0) throw new Error('Add at least one step')
      if (STEPS[step].key === 'sending' && !c.linkedin_account_id) throw new Error('Pick a LinkedIn account')
      await save()
      setStep(step + 1)
    } catch (e) { toast(e.message, 'error') } finally { setBusy(false) }
  }

  const addLeads = async (excludeDups) => {
    setBusy(true)
    try {
      const saved = c.id ? c : await save()
      const body = { ...leadSel, exclude_ids: excludeDups && dups ? dups.map((d) => d.contact_id) : [] }
      const r = await post(`/campaigns/${saved.id}/leads`, body)
      toast(`Added ${r.added} leads (${r.total} in campaign)`)
      const fresh = await get(`/campaigns/${saved.id}`)
      setC((p) => ({ ...p, stats: fresh.stats, id: saved.id }))
      setDups(null)
    } catch (e) { toast(e.message, 'error') } finally { setBusy(false) }
  }
  const checkDups = async () => {
    const saved = c.id ? c : await save()
    const d = await post(`/campaigns/${saved.id}/duplicates`, leadSel)
    setDups(d)
    if (!d.length) addLeads(false)
  }

  const launch = async () => {
    setBusy(true)
    try {
      await save()
      await post(`/campaigns/${c.id}/status`, { status: 'running' })
      toast('Campaign launched. The engine picks it up within a minute.')
      window.dispatchEvent(new Event('pl:refresh'))
      nav(`/campaigns/${c.id}`)
    } catch (e) { toast(e.message, 'error') } finally { setBusy(false) }
  }

  const typeMeta = CAMPAIGN_TYPES.find((t) => t.type === c.type)

  return (
    <div className="mx-auto max-w-6xl pb-24">
      <div className="card">
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4 dark:border-ink-800">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-700 dark:bg-ink-800">{typeMeta && <typeMeta.icon className="h-5 w-5" />}</div>
          <div className="flex-1"><div className="font-bold">{c.id ? 'Edit campaign' : 'New campaign'}</div><div className="text-xs text-slate-500">{c.name} · {typeMeta?.title}</div></div>
          <button className="btn-secondary btn-sm" disabled={busy} onClick={async () => { await save(); toast('Draft saved'); nav('/campaigns?status=' + (c.status || 'draft')) }}><Save className="h-3.5 w-3.5" />Save & exit</button>
        </div>
        <div className="flex min-h-[560px]">
          <div className="w-60 shrink-0 border-r border-slate-100 p-3 dark:border-ink-800">
            {STEPS.map((s, i) => (
              <button key={s.key} onClick={() => (c.id || i === 0) && setStep(i)} className={cx('mb-1 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left', step === i ? 'bg-brand-50 dark:bg-ink-800' : 'hover:bg-slate-50 dark:hover:bg-ink-800/50')}>
                <span className={cx('grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold', i < step ? 'bg-brand-600 text-white' : step === i ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-500 dark:bg-ink-950')}>{i < step ? <Check className="h-3.5 w-3.5" /> : i + 1}</span>
                <span><span className={cx('block text-sm font-semibold', step === i && 'text-brand-800 dark:text-brand-200')}>{s.title}</span><span className="block text-[11px] text-slate-500">{s.sub}</span></span>
              </button>
            ))}
          </div>
          <div className="min-w-0 flex-1 bg-slate-50/40 p-6 dark:bg-ink-950/20">
            {STEPS[step].key === 'channels' && (
              <div className="space-y-5">
                <div><h2 className="text-lg font-bold">How do you want to reach people?</h2><p className="text-sm text-slate-500">Pick the channels. The builder only offers the steps that fit.</p></div>
                <div className="grid gap-3 md:grid-cols-3">
                  {[['linkedin', Linkedin, 'LinkedIn only', 'Invitations, messages and profile actions from your LinkedIn account.'], ['linkedin_email', Mail, 'LinkedIn + email', 'Add email steps for people whose address you have.'], ['email', Mail, 'Email only', 'Cold email sequence from a connected mailbox.']].map(([v, I, t, d]) => {
                    const disabled = v !== 'linkedin' && mailboxes.length === 0
                    return (
                      <button key={v} disabled={disabled} onClick={() => set({ channels: v })} className={cx('relative rounded-2xl border-2 bg-white p-4 text-left transition dark:bg-ink-900', c.channels === v ? 'border-brand-500' : 'border-transparent shadow-sm', disabled && 'opacity-50')}>
                        {c.channels === v && <Check className="absolute right-3 top-3 h-5 w-5 rounded-full bg-brand-600 p-0.5 text-white" />}
                        <I className="h-6 w-6 text-brand-700" /><div className="mt-2 font-semibold">{t}</div><p className="mt-1 text-xs text-slate-500">{d}</p>
                        {disabled && <p className="mt-2 text-xs font-semibold text-amber-700">Connect a mailbox first (Email accounts).</p>}
                      </button>
                    )
                  })}
                </div>
                <div className="card p-4">
                  <label className="label">Campaign name</label>
                  <input className="input" maxLength={300} value={c.name} onChange={(e) => set({ name: e.target.value })} />
                  <p className="hint">Only your team sees this.</p>
                </div>
              </div>
            )}

            {STEPS[step].key === 'leads' && (
              <div className="space-y-5">
                <div><h2 className="text-lg font-bold">Who should this campaign reach?</h2><p className="text-sm text-slate-500">Let the campaign find people on LinkedIn for you, or use contacts you already have. People on the do-not-contact list are always skipped.</p></div>
                <div className="grid gap-3 md:grid-cols-2">
                  {[[true, Search, 'Find people on LinkedIn', 'Type who you want, like "Laravel developer" or "founder CEO". The campaign searches LinkedIn with your account and adds people as it goes.'], [false, List, 'Use my contacts', 'Pick a list you imported or synced (Contacts or Connections).']].map(([on, Icon, title, sub]) => (
                    <button key={title} onClick={() => set({ settings: { ...c.settings, lead_search: { ...(c.settings?.lead_search || { network: ['S', 'O'], max_leads: 25, per_run: 10 }), enabled: on } } })} className={cx('card flex gap-3 p-4 text-left', !!c.settings?.lead_search?.enabled === on ? 'ring-2 ring-brand-600' : 'hover:bg-slate-50 dark:hover:bg-ink-800/50')}>
                      <Icon className="mt-0.5 h-5 w-5 shrink-0 text-brand-700" /><span><span className="block font-semibold">{title}{on && <span className="badge ml-2 bg-brand-50 text-brand-700">Recommended</span>}</span><span className="block text-sm text-slate-500">{sub}</span></span>
                    </button>
                  ))}
                </div>
                {c.settings?.lead_search?.enabled ? (() => {
                  const ls = c.settings.lead_search
                  const setLs = (patch) => set({ settings: { ...c.settings, lead_search: { ...ls, ...patch } } })
                  const st = c.settings?.lead_search_state
                  return (
                    <div className="card space-y-4 p-4">
                      <div><label className="label">Search LinkedIn for</label><input className="input" placeholder='e.g. Laravel developer, Project manager' value={ls.keywords || ''} onChange={(e) => setLs({ keywords: e.target.value })} /><p className="hint">The same words you would type in LinkedIn's search box. Separate several searches with commas; check the spelling, LinkedIn finds nobody for misspelled words. Use one campaign per audience (one for business owners, one for Laravel developers).</p></div>
                      <div className="grid gap-3 md:grid-cols-5">
                        <LocationPicker ls={ls} setLs={setLs} />
                        <div><label className="label">Who</label><Select className="input" value={(ls.network || []).join(',')} onChange={(e) => setLs({ network: e.target.value.split(',') })}><option value="S,O">New people (2nd and 3rd degree)</option><option value="S">Only 2nd degree (friends of friends)</option><option value="F">My connections (1st degree)</option></Select></div>
                        <div><label className="label">People in total</label><input type="number" min="0" className="input" placeholder="No limit" value={ls.max_leads || ''} onChange={(e) => setLs({ max_leads: e.target.value === '' ? 0 : Math.max(0, Number(e.target.value) || 0) })} /><p className="mt-1 text-xs text-slate-500">Leave empty for no limit: it keeps finding people until LinkedIn has no more results.</p></div>
                        <div><label className="label">Add per search</label><input type="number" min="1" className="input" value={ls.per_run || 10} onChange={(e) => setLs({ per_run: Number(e.target.value) || 10 })} /></div>
                      </div>
                      <p className="text-sm text-slate-500">After you launch, the first people are added within a few minutes and the campaign searches again whenever its queue runs low. There is no daily limit. {c.stats?.leads ? <b>{c.stats.leads} people found so far.</b> : null} {st?.message && <span>Last search: {st.message}</span>}</p>
                    </div>
                  )
                })() : (<>
                <div className="card grid gap-3 p-4 md:grid-cols-3">
                  <div><label className="label">List</label><Select className="input" value={leadSel.list_id} onChange={(e) => setLeadSel({ ...leadSel, list_id: e.target.value })}><option value="">All contacts</option>{lists.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.contacts_count})</option>)}</Select></div>
                  <div><label className="label">Minimum ICP score</label><input type="number" className="input" placeholder="e.g. 50" value={leadSel.min_icp} onChange={(e) => setLeadSel({ ...leadSel, min_icp: e.target.value })} /></div>
                  <div><label className="label">Connection status</label><Select className="input" value={leadSel.connection_status} onChange={(e) => setLeadSel({ ...leadSel, connection_status: e.target.value })}><option value="">Anyone</option><option value="none">Not invited yet</option><option value="connected">Already connected</option><option value="pending">Invite pending</option></Select></div>
                </div>
                <div className="card">
                  <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-ink-800">
                    <div className="text-sm"><b>{leadPreview?.total ?? '…'}</b> matching contacts · <b>{c.stats?.leads || 0}</b> already in this campaign</div>
                    <button className="btn-primary btn-sm" disabled={busy || !leadPreview?.total} onClick={checkDups}><Users className="h-3.5 w-3.5" />Add {leadPreview?.total || 0} leads</button>
                  </div>
                  {dups?.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 border-b border-amber-100 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                      <AlertTriangle className="h-4 w-4" />{dups.length} people are already in another running campaign.
                      <button className="btn-secondary btn-sm" onClick={() => addLeads(true)}>Skip them</button>
                      <button className="btn-secondary btn-sm" onClick={() => addLeads(false)}>Add anyway</button>
                    </div>
                  )}
                  {(leadPreview?.data || []).map((p) => (
                    <div key={p.id} className="flex items-center justify-between border-b border-slate-100 px-4 py-2 text-sm last:border-0 dark:border-ink-800"><span><b>{p.first_name} {p.last_name}</b> <span className="text-slate-500">· {p.headline}</span></span><span className="text-xs text-slate-500">ICP {p.icp_score ?? '—'}</span></div>
                  ))}
                  {leadPreview?.total > 5 && <div className="px-4 py-2 text-xs text-slate-500">…and {leadPreview.total - 5} more</div>}
                </div>
                </>)}
                <div className="card p-4">
                  <label className="label">Skip leads below this ICP score when the campaign runs (optional)</label>
                  <input type="number" className="input w-40" value={c.min_icp_score || ''} onChange={(e) => set({ min_icp_score: e.target.value ? Number(e.target.value) : null })} />
                </div>
              </div>
            )}

            {STEPS[step].key === 'sequence' && (
              <div className="space-y-4">
                <div><h2 className="text-lg font-bold">Build the sequence</h2><p className="text-sm text-slate-500">Steps run top to bottom for every lead. Use {'{first_name}'} and other variables to personalise.</p></div>
                <div className="mx-auto max-w-3xl"><StepList steps={c.steps} onChange={(steps) => set({ steps })} channel={c.channels} accountId={c.linkedin_account_id} /></div>
              </div>
            )}

            {STEPS[step].key === 'sending' && (
              <div className="space-y-5">
                <div><h2 className="text-lg font-bold">When and from where</h2><p className="text-sm text-slate-500">No limits: actions go out one after another, any day and any time.</p></div>
                <div className="card grid gap-4 p-4 md:grid-cols-2">
                  <div>
                    <label className="label">LinkedIn account</label>
                    <Select className="input" value={c.linkedin_account_id || ''} onChange={(e) => set({ linkedin_account_id: Number(e.target.value) })}><option value="">Choose…</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.status})</option>)}</Select>
                    {account && <p className="hint">No daily limits · {account.timezone}</p>}
                  </div>
                  {c.channels !== 'linkedin' && (
                    <div><label className="label">Mailbox</label><Select className="input" value={c.email_account_id || ''} onChange={(e) => set({ email_account_id: Number(e.target.value) })}><option value="">Choose…</option>{mailboxes.map((m) => <option key={m.id} value={m.id}>{m.email}</option>)}</Select></div>
                  )}
                </div>
                <div className="card space-y-4 p-4">
                  <div>
                    <label className="label">Sending days</label>
                    <div className="flex flex-wrap gap-1.5">{DAYS.map(([d, l]) => {
                      const days = c.schedule?.days || [1, 2, 3, 4, 5]
                      const on = days.includes(d)
                      return <button key={d} onClick={() => set({ schedule: { ...c.schedule, days: on ? days.filter((x) => x !== d) : [...days, d].sort() } })} className={cx('w-14 rounded-lg border py-1.5 text-sm font-semibold', on ? 'border-brand-500 bg-brand-50 text-brand-800 dark:bg-ink-800' : 'border-slate-200 text-slate-500 dark:border-ink-800')}>{l}</button>
                    })}</div>
                  </div>
                  <div className="flex flex-wrap items-end gap-3">
                    <div><label className="label">From</label><input type="time" className="input" value={c.schedule?.start || '09:00'} onChange={(e) => set({ schedule: { ...c.schedule, start: e.target.value } })} /></div>
                    <div><label className="label">To</label><input type="time" className="input" value={c.schedule?.end || '18:00'} onChange={(e) => set({ schedule: { ...c.schedule, end: e.target.value } })} /></div>
                    <p className="pb-2 text-xs text-slate-500">Not enforced: sending runs any day, any time.</p>
                  </div>
                </div>
                <div className="card space-y-3 p-4">
                  <Toggle checked={c.settings?.stop_on_reply !== false} onChange={(v) => set({ settings: { ...c.settings, stop_on_reply: v } })} label="Stop the sequence when someone replies" description="Recommended. Replies go to the inbox and the AI drafts an answer." />
                  <Toggle checked={!!c.settings?.skip_already_contacted} onChange={(v) => set({ settings: { ...c.settings, skip_already_contacted: v } })} label="Skip people already reached by another campaign" />
                </div>
              </div>
            )}

            {STEPS[step].key === 'review' && (
              <div className="space-y-4">
                <div><h2 className="text-lg font-bold">Review & launch</h2><p className="text-sm text-slate-500">Check everything once. You can pause at any time.</p></div>
                <div className="grid gap-3 md:grid-cols-3">
                  <div className="card p-4"><div className="text-xs text-slate-500">Leads</div><div className="text-2xl font-bold">{c.stats?.leads || 0}</div>{c.settings?.lead_search?.enabled ? <div className="mt-1 truncate text-xs text-slate-500">+ finds {c.settings.lead_search.max_leads ? 'up to ' + c.settings.lead_search.max_leads : 'unlimited'} people for “{c.settings.lead_search.keywords || '…'}”</div> : !c.stats?.leads && <button className="mt-1 text-xs font-semibold text-brand-700" onClick={() => setStep(1)}>Add leads first</button>}</div>
                  <div className="card p-4"><div className="text-xs text-slate-500">Steps</div><div className="text-2xl font-bold">{countSteps(c.steps)}</div></div>
                  <div className="card p-4"><div className="text-xs text-slate-500">Sender</div><div className="truncate text-lg font-bold">{account?.name || '—'}</div><div className="text-xs text-slate-500">{(c.schedule?.days || []).length} days · {c.schedule?.start}–{c.schedule?.end}</div></div>
                </div>
                <div className="card divide-y divide-slate-100 dark:divide-ink-800">
                  {flatten(c.steps).map((s) => {
                    const m = STEP_TYPES[s.type]
                    return <div key={s.id + s.label} className="flex items-center gap-3 px-4 py-2.5 text-sm"><span className="w-10 font-mono text-xs text-slate-400">{s.label}</span><m.icon className="h-4 w-4 text-brand-700" /><span className="font-semibold">{m.label}</span><span className="text-xs text-slate-500">after {s.delay?.value || 0} {s.delay?.unit || 'days'}</span>{s.ai && <span className="badge bg-violet-50 text-violet-700">AI</span>}{s.variants?.length > 0 && <span className="badge bg-slate-100 text-slate-600">A/B</span>}<span className="ml-auto max-w-sm truncate text-xs text-slate-500">{s.note || s.body || ''}</span></div>
                  })}
                </div>
                {account?.live ? (
                  <div className="flex gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><AlertTriangle className="h-5 w-5 shrink-0" />Live mode is on for this account. Launching sends real invitations and messages from {account.name}'s LinkedIn within the daily limits. LinkedIn can restrict accounts that use automation.</div>
                ) : (
                  <div className="flex gap-2 rounded-xl border border-brand-200 bg-brand-50 p-4 text-sm text-brand-900 dark:border-brand-900 dark:bg-ink-900 dark:text-brand-200"><ShieldCheck className="h-5 w-5 shrink-0" />Simulation mode: nothing is sent to LinkedIn. Acceptances and replies are simulated so you can see the whole flow.</div>
                )}
              </div>
            )}

            <div className="mt-8 flex justify-between">
              <button className="btn-secondary" disabled={step === 0} onClick={() => setStep(step - 1)}><ChevronLeft className="h-4 w-4" />Back</button>
              {step < STEPS.length - 1 ? (
                <button className="btn-primary" disabled={busy} onClick={next}>{busy && <Spinner />}Continue<ChevronRight className="h-4 w-4" /></button>
              ) : c.status === 'running' ? (
                <button className="btn-primary" disabled={busy} onClick={async () => { await save(); toast('Changes saved'); nav(`/campaigns/${c.id}`) }}>Save changes</button>
              ) : (
                <button className="btn-primary" disabled={busy || !(c.stats?.leads || (c.settings?.lead_search?.enabled && String(c.settings.lead_search.keywords || '').trim()))} onClick={launch}>{busy ? <Spinner /> : <Rocket className="h-4 w-4" />}Launch campaign</button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
