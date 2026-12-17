import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Users, Plus, Search, Filter, Columns3, Ban, Download, Upload, Trash2, Tag, FolderInput, RefreshCw, MailSearch, Send, ShieldOff, MoreHorizontal, Pencil, KanbanSquare, UserCheck } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { get, post, put, del, qs, download, fmtDate, fullName } from '../lib/api'
import { Avatar, Badge, Confirm, Empty, IcpBadge, Loading, Menu, MenuItem, Modal, PageHeader, Pagination, StatusBadge, AccountPicker, Select, cx, label, useAction, useToast } from '../components/ui'
import ImportModal from '../components/ImportModal'
import AddToPipelineModal from '../components/AddToPipelineModal'
import ContactDrawer from '../components/ContactDrawer'

const ALL_COLS = [
  ['headline', 'Headline'], ['company', 'Company'], ['location', 'Location'], ['icp', 'ICP score'], ['tags', 'Tags'],
  ['connection', 'Connection'], ['lead_status', 'Lead status'], ['email', 'Email'], ['phone', 'Phone'], ['list', 'List'], ['campaign', 'Campaign'], ['assigned', 'Assigned to'], ['added', 'Added'],
]

export function ListSidebar({ kind = 'contacts', value, onChange, extra = [], accountId = '' }) {
  const [lists, setLists] = useState([])
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState(null)
  const [run] = useAction()
  const [counts, setCounts] = useState({})
  const load = () => { get(`/lists`).then(setLists); if (kind === 'contacts') get(`/contacts/list-counts${accountId ? `?account_id=${accountId}` : ''}`).then(setCounts).catch(() => {}) }
  useEffect(() => { load() }, [])
  const shown = lists.filter((l) => l.name.toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="card w-60 shrink-0 self-start p-3">
      <div className="mb-2 flex items-center justify-between px-1">
        <span className="text-sm font-bold">Lists</span>
        {useAuth().user?.role !== 'member' && <button className="btn-primary btn-sm" onClick={() => setEdit({ name: '' })}><Plus className="h-3.5 w-3.5" />Add list</button>}
      </div>
      <div className="relative mb-2"><Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" /><input className="input py-1.5 pl-8 text-xs" placeholder="Search lists" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {[{ id: '', name: kind === 'connections' ? 'All connections' : 'All contacts', n: counts.all }, ...(kind === 'contacts' ? [{ id: 'connections', name: 'My connections', n: counts.connections }, { id: 'none', name: 'Not in any list', n: counts.none }] : []), ...extra].map((l) => (
        <button key={String(l.id)} onClick={() => onChange(l.id)} className={cx('mb-0.5 flex w-full items-center rounded-lg px-2.5 py-2 text-left text-sm font-medium', value === l.id ? 'bg-brand-50 text-brand-800 dark:bg-ink-800 dark:text-brand-200' : 'hover:bg-slate-50 dark:hover:bg-ink-800')}><span className="flex-1">{l.name}</span>{l.n != null && <span className="text-xs text-slate-400">{l.n}</span>}</button>
      ))}
      {kind === 'contacts' && (counts.campaigns || []).filter((cp) => cp.name.toLowerCase().includes(q.toLowerCase())).length > 0 && (
        <div className="mb-2 mt-3">
          <div className="mb-1 px-2.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">Campaigns</div>
          <div className="max-h-[30vh] overflow-y-auto scroll-thin">
            {counts.campaigns.filter((cp) => cp.name.toLowerCase().includes(q.toLowerCase())).map((cp) => (
              <button key={cp.id} onClick={() => onChange(`campaign:${cp.id}`)} title={`Everyone in the campaign "${cp.name}"`} className={cx('mb-0.5 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm', value === `campaign:${cp.id}` ? 'bg-brand-50 text-brand-800 dark:bg-ink-800 dark:text-brand-200' : 'hover:bg-slate-50 dark:hover:bg-ink-800')}>
                <span className={cx('h-1.5 w-1.5 shrink-0 rounded-full', cp.status === 'running' ? 'bg-emerald-500' : cp.status === 'paused' ? 'bg-amber-400' : 'bg-slate-300')} />
                <span className="flex-1 truncate">{cp.name}</span><span className="text-xs text-slate-400">{cp.n}</span>
              </button>
            ))}
          </div>
          <div className="mb-1 mt-3 px-2.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">Your lists</div>
        </div>
      )}
      {shown.length === 0 && q && <p className="px-2 py-3 text-xs text-slate-500">No list found.</p>}
      <div className="max-h-[55vh] overflow-y-auto scroll-thin">
        {shown.map((l) => (
          <div key={l.id} className={cx('group mb-0.5 flex items-center rounded-lg', value === l.id ? 'bg-brand-50 text-brand-800 dark:bg-ink-800 dark:text-brand-200' : 'hover:bg-slate-50 dark:hover:bg-ink-800')}>
            <button onClick={() => onChange(l.id)} className="flex flex-1 items-center justify-between truncate px-2.5 py-2 text-left text-sm"><span className="truncate">{l.name}</span><span className="text-xs text-slate-400">{l.contacts_count}</span></button>
            <button className="hidden px-1.5 text-slate-400 group-hover:block" onClick={() => setEdit(l)}><Pencil className="h-3 w-3" /></button>
          </div>
        ))}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} size="sm" title={edit?.id ? 'Edit list' : 'New list'} footer={<>
        {edit?.id && <button className="btn-ghost mr-auto text-rose-600" onClick={async () => { await run(() => del(`/lists/${edit.id}`), 'List deleted (contacts kept)'); setEdit(null); load(); if (value === edit.id) onChange('') }}>Delete</button>}
        <button className="btn-secondary" onClick={() => setEdit(null)}>Cancel</button>
        <button className="btn-primary" onClick={async () => { await run(() => edit.id ? put(`/lists/${edit.id}`, { name: edit.name }) : post('/lists', { name: edit.name, kind }), 'Saved'); setEdit(null); load() }}>Save</button>
      </>}>
        <input className="input" autoFocus value={edit?.name || ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="List name" />
      </Modal>
    </div>
  )
}

export function AddToCampaignModal({ open, onClose, contactIds }) {
  const [campaigns, setCampaigns] = useState([])
  const [cid, setCid] = useState('')
  const [dups, setDups] = useState(null)
  const [run, busy] = useAction()
  useEffect(() => { if (open) get('/campaigns?status=all').then((r) => setCampaigns(r.campaigns.filter((c) => ['draft', 'running', 'paused'].includes(c.status)))) }, [open])
  useEffect(() => { setDups(null); if (cid) post(`/campaigns/${cid}/duplicates`, { contact_ids: contactIds }).then(setDups) }, [cid])
  return (
    <Modal open={open} onClose={onClose} title={`Add ${contactIds.length} contacts to a campaign`} footer={<>
      <button className="btn-secondary" onClick={onClose}>Cancel</button>
      {dups?.length > 0 && <button className="btn-secondary" disabled={busy} onClick={async () => { await run(() => post(`/campaigns/${cid}/leads`, { contact_ids: contactIds, exclude_ids: dups.map((d) => d.contact_id) }), (r) => `Added ${r.added} (skipped ${dups.length} already in other campaigns)`); onClose() }}>Add without duplicates</button>}
      <button className="btn-primary" disabled={!cid || busy} onClick={async () => { await run(() => post(`/campaigns/${cid}/leads`, { contact_ids: contactIds }), (r) => `Added ${r.added} contacts`); onClose() }}>Add all</button>
    </>}>
      <label className="label">Campaign</label>
      <select className="input" value={cid} onChange={(e) => setCid(e.target.value)}><option value="">Choose…</option>{campaigns.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.status})</option>)}</select>
      {dups?.length > 0 && <div className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{dups.length} of these people are already in another running campaign ({[...new Set(dups.map((d) => d.campaign.name))].join(', ')}).</div>}
    </Modal>
  )
}

export default function Contacts() {
  const [params, setParams] = useSearchParams()
  const toast = useToast()
  const { user } = useAuth()
  const member = user?.role === 'member'
  const [assignedTo, setAssignedTo] = useState(() => params.get('assigned_to') || '')
  const [assignOpen, setAssignOpen] = useState(false)
  const [team, setTeam] = useState([])
  useEffect(() => { if (!member) get('/users').then((u) => setTeam((u || []).filter((x) => x.active !== false && !x.email.endsWith('@peersleads.test')))).catch(() => {}) }, [member])
  const [listId, setListId] = useState('')
  const [accountId, setAccountId] = useState('')
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState({ min_icp: '', connection_status: '', lead_status: '', tag: '', location: '', campaign_id: '', open_profile: false, has_email: false })
  const [showFilters, setShowFilters] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const [page, setPage] = useState(1)
  const [sort, setSort] = useState('created_at')
  const [data, setData] = useState(null)
  const [selected, setSelected] = useState([])
  const [cols, setCols] = useState(() => JSON.parse(localStorage.getItem('pl_contact_cols') || '["headline","email","phone","connection","lead_status","campaign"]'))
  const [importOpen, setImportOpen] = useState(params.get('import') === '1')
  const [openId, setOpenId] = useState(null)
  useEffect(() => { const o = params.get('open'); if (o) setOpenId(Number(o)) }, [])
  const [tagModal, setTagModal] = useState(null)
  const [moveOpen, setMoveOpen] = useState(false)
  const [campaignOpen, setCampaignOpen] = useState(false)
  const [pipelineOpen, setPipelineOpen] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  const [lists, setLists] = useState([])
  const [tags, setTags] = useState([])
  const [campaigns, setCampaigns] = useState([])
  const [run, busy] = useAction()
  const [refreshTask, setRefreshTask] = useState(null)
  const startRefresh = async () => {
    try {
      const r = await post('/contacts-refresh-details', { ids: selected })
      toast(selected.length ? `Updating ${selected.length} people from LinkedIn in the background` : 'Updating everyone without a photo, in the background. Photos appear as each profile is read.')
      setRefreshTask({ account: r.account_id, message: 'Starting…' })
    } catch (e) { toast(e.message, 'error') }
  }
  useEffect(() => {
    if (!refreshTask) return
    const t = setInterval(async () => {
      const a = await get(`/linkedin-accounts/${refreshTask.account}`).catch(() => null)
      const task = a?.task
      if (task?.task === 'refresh_details' && task.status === 'running') setRefreshTask((x) => ({ ...x, message: task.message }))
      else { clearInterval(t); setRefreshTask(null); if (task?.message) toast(task.message) }
      load()
    }, 8000)
    return () => clearInterval(t)
  }, [refreshTask?.account])

  const query = useMemo(() => ({ list_id: String(listId).startsWith('campaign:') ? '' : listId, search, blocked: blocked ? 1 : '', page, sort, dir: sort === 'first_name' ? 'asc' : 'desc', per_page: 25, ...filters, open_profile: filters.open_profile ? 1 : '', has_email: filters.has_email ? 1 : '', account_id: accountId, assigned_to: assignedTo, ...(String(listId).startsWith('campaign:') ? { campaign_id: String(listId).slice(9) } : {}) }), [listId, accountId, assignedTo, search, blocked, page, sort, filters])
  const load = async () => { setData(await get(`/contacts${qs(query)}`)) }
  useEffect(() => { const t = setTimeout(load, search ? 250 : 0); return () => clearTimeout(t) }, [query])
  useEffect(() => { get('/lists').then(setLists); get('/contacts/tags').then(setTags); get('/campaigns').then((r) => setCampaigns(r.campaigns || [])).catch(() => {}) }, [data?.total])
  useEffect(() => { localStorage.setItem('pl_contact_cols', JSON.stringify(cols)) }, [cols])
  useEffect(() => { setSelected([]) }, [listId, blocked, search, filters])

  const bulk = async (action, extra = {}) => {
    await run(() => post('/contacts/bulk', { ids: selected, action, ...extra }), (r) => `${label(action)}: ${r.count} contacts`)
    setSelected([]); load()
  }
  const has = (c) => cols.includes(c)
  const rows = data?.data || []
  const allChecked = rows.length > 0 && rows.every((r) => selected.includes(r.id))
  const activeFilters = Object.values(filters).filter(Boolean).length

  return (
    <div className="mx-auto max-w-[1400px]">
      <PageHeader icon={Users} title="Contacts" subtitle="Everyone you can reach, scored against your ideal customer."
        actions={member ? null : <>
          {team.length > 1 && (
            <Select className="input w-44" value={assignedTo} onChange={(e) => { setAssignedTo(e.target.value); setPage(1) }} title="Show the leads of one sales team member">
              <option value="">Anyone's leads</option><option value="none">Not assigned</option>
              {team.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </Select>
          )}
          <AccountPicker value={accountId} onChange={(v) => { setAccountId(v); setListId(''); setPage(1) }} />
          <button className={cx('btn-secondary', blocked && 'border-rose-300 text-rose-700')} onClick={() => setBlocked(!blocked)}><Ban className="h-4 w-4" />{blocked ? 'Showing blocked' : 'Blocked'}</button>
          <button className="btn-secondary" disabled={!!refreshTask} onClick={startRefresh} title="Reads each profile on LinkedIn: photo, email and phone (connections), company details">
            <RefreshCw className={cx('h-4 w-4', refreshTask && 'animate-spin')} />{refreshTask ? (refreshTask.message || 'Updating…') : 'Update photos & details'}
          </button>
          <button className="btn-secondary" onClick={() => download(`/contacts/export${qs({ ...query, page: '', per_page: '' })}`, 'contacts.csv')}><Download className="h-4 w-4" />Export</button>
          <button className="btn-primary" onClick={() => setImportOpen(true)}><Upload className="h-4 w-4" />Import</button>
        </>} />

      <div className="flex gap-5">
        <ListSidebar key={accountId} accountId={accountId} value={listId} onChange={(v) => { setListId(v); setPage(1) }} />
        <div className="card min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3 dark:border-ink-800">
            <div className="relative min-w-60 flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input className="input pl-9" placeholder="Search by name, title or company…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} /></div>
            <button className={cx('btn-secondary', activeFilters && 'border-brand-400 text-brand-700')} onClick={() => setShowFilters(!showFilters)}><Filter className="h-4 w-4" />Filters{activeFilters ? ` (${activeFilters})` : ''}</button>
            <select className="input w-44" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="created_at">Newest first</option><option value="icp_score">Best ICP score</option><option value="first_name">Name A–Z</option><option value="company">Company</option>
            </select>
            <Menu trigger={<button className="btn-secondary"><Columns3 className="h-4 w-4" />Edit columns</button>}>
              <div className="p-2" onClick={(e) => e.stopPropagation()}>
                {ALL_COLS.map(([k, l]) => (
                  <label key={k} className="flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-slate-50 dark:hover:bg-ink-800">
                    <input type="checkbox" checked={has(k)} onChange={() => setCols(has(k) ? cols.filter((c) => c !== k) : [...cols, k])} />{l}
                  </label>
                ))}
              </div>
            </Menu>
          </div>
          {showFilters && (
            <div className="grid grid-cols-2 gap-3 border-b border-slate-100 bg-slate-50/60 p-3 md:grid-cols-4 dark:border-ink-800 dark:bg-ink-950/30">
              <div><label className="label">Minimum ICP score</label><input type="number" className="input" value={filters.min_icp} onChange={(e) => setFilters({ ...filters, min_icp: e.target.value })} placeholder="e.g. 60" /></div>
              <div><label className="label">Connection</label><select className="input" value={filters.connection_status} onChange={(e) => setFilters({ ...filters, connection_status: e.target.value })}><option value="">Any</option><option value="none">Not invited</option><option value="pending">Invite pending</option><option value="connected">Connected</option><option value="withdrawn">Withdrawn</option></select></div>
              <div><label className="label">Lead status</label><select className="input" value={filters.lead_status} onChange={(e) => setFilters({ ...filters, lead_status: e.target.value })}><option value="">Any</option>{['new', 'contacted', 'replied', 'interested', 'not_interested', 'meeting', 'won', 'lost'].map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></div>
              <div><label className="label">Tag</label><select className="input" value={filters.tag} onChange={(e) => setFilters({ ...filters, tag: e.target.value })}><option value="">Any</option>{tags.map((t) => <option key={t}>{t}</option>)}</select></div>
              <div><label className="label">Campaign</label><select className="input" value={filters.campaign_id} onChange={(e) => setFilters({ ...filters, campaign_id: e.target.value })}><option value="">Any</option><option value="none">Not in any campaign</option>{campaigns.map((cp) => <option key={cp.id} value={cp.id}>{cp.name}</option>)}</select></div>
              <div><label className="label">Location contains</label><input className="input" value={filters.location} onChange={(e) => setFilters({ ...filters, location: e.target.value })} placeholder="e.g. Gujarat" /></div>
              <label className="mt-6 flex items-center gap-2 text-sm"><input type="checkbox" checked={filters.open_profile} onChange={(e) => setFilters({ ...filters, open_profile: e.target.checked })} />Open profiles only</label>
              <label className="mt-6 flex items-center gap-2 text-sm"><input type="checkbox" checked={filters.has_email} onChange={(e) => setFilters({ ...filters, has_email: e.target.checked })} />Has email</label>
              <div className="mt-5"><button className="btn-ghost btn-sm" onClick={() => setFilters({ min_icp: '', connection_status: '', lead_status: '', tag: '', location: '', campaign_id: '', open_profile: false, has_email: false })}>Clear filters</button></div>
            </div>
          )}
          {selected.length > 0 && !member && (
            <div className="flex flex-wrap items-center gap-2 border-b border-brand-100 bg-brand-50 px-3 py-2 text-sm dark:border-ink-800 dark:bg-ink-800/60">
              <b>{selected.length} selected</b>
              <button className="btn-primary btn-sm" onClick={() => setCampaignOpen(true)}><Send className="h-3.5 w-3.5" />Add to campaign</button>
              {team.length > 1 && <button className="btn-secondary btn-sm" onClick={() => setAssignOpen(true)}><UserCheck className="h-3.5 w-3.5" />Assign to…</button>}
              <button className="btn-secondary btn-sm" onClick={() => setPipelineOpen(true)}><KanbanSquare className="h-3.5 w-3.5" />Add to pipeline</button>
              <button className="btn-secondary btn-sm" onClick={() => setTagModal('tag')}><Tag className="h-3.5 w-3.5" />Tag</button>
              <button className="btn-secondary btn-sm" onClick={() => setMoveOpen(true)}><FolderInput className="h-3.5 w-3.5" />Move to list</button>
              <button className="btn-secondary btn-sm" onClick={() => bulk('rescore')}><RefreshCw className="h-3.5 w-3.5" />Re-score ICP</button>
              <button className="btn-secondary btn-sm" onClick={() => bulk('find_email')}><MailSearch className="h-3.5 w-3.5" />Find emails</button>
              <button className="btn-secondary btn-sm" onClick={() => bulk(blocked ? 'unblock' : 'block')}><Ban className="h-3.5 w-3.5" />{blocked ? 'Unblock' : 'Block'}</button>
              <button className="btn-secondary btn-sm" onClick={() => bulk('dnc')}><ShieldOff className="h-3.5 w-3.5" />Do not contact</button>
              <button className="btn-ghost btn-sm text-rose-600" onClick={() => setConfirmDel(true)}><Trash2 className="h-3.5 w-3.5" />Delete</button>
            </div>
          )}
          {!data ? <Loading /> : rows.length === 0 ? (
            <Empty title="No contacts found" text={search || activeFilters ? 'Try adjusting or clearing the search and filters.' : 'Import your first leads to start reaching out.'} action={<button className="btn-primary" onClick={() => setImportOpen(true)}><Upload className="h-4 w-4" />Import contacts</button>} />
          ) : (
            <div className="overflow-x-auto scroll-thin">
              <table className="w-full text-sm">
                <thead className="table-head"><tr>
                  <th className="w-10 px-3 py-2.5"><input type="checkbox" checked={allChecked} onChange={() => setSelected(allChecked ? [] : rows.map((r) => r.id))} /></th>
                  <th className="px-3 py-2.5">Name</th>
                  {has('headline') && <th className="px-3 py-2.5">Headline</th>}
                  {has('company') && <th className="px-3 py-2.5">Company</th>}
                  {has('location') && <th className="px-3 py-2.5">Location</th>}
                  {has('icp') && <th className="px-3 py-2.5">ICP score</th>}
                  {has('tags') && <th className="px-3 py-2.5">Tags</th>}
                  {has('connection') && <th className="px-3 py-2.5">Connection</th>}
                  {has('lead_status') && <th className="px-3 py-2.5">Lead status</th>}
                  {has('email') && <th className="px-3 py-2.5">Email</th>}
                  {has('phone') && <th className="px-3 py-2.5">Phone</th>}
                  {has('list') && <th className="px-3 py-2.5">List</th>}
                  {has('campaign') && <th className="px-3 py-2.5">Campaign</th>}
                  {has('assigned') && <th className="px-3 py-2.5">Assigned to</th>}
                  {has('added') && <th className="px-3 py-2.5">Added</th>}
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr></thead>
                <tbody>
                  {rows.map((c) => (
                    <tr key={c.id} className="table-row">
                      <td className="px-3 py-2.5"><input type="checkbox" checked={selected.includes(c.id)} onChange={() => setSelected(selected.includes(c.id) ? selected.filter((x) => x !== c.id) : [...selected, c.id])} /></td>
                      <td className="px-3 py-2.5"><button className="flex items-center gap-2.5 text-left" onClick={() => setOpenId(c.id)}><Avatar name={fullName(c)} src={c.avatar_url} /><span className="font-semibold hover:text-brand-700">{fullName(c)}</span>{c.custom_fields?.demo && <span className="text-[10px] text-amber-600" title="Sample profile created in Simulation mode">sample</span>}</button></td>
                      {has('headline') && <td className="max-w-72 truncate px-3 py-2.5 text-slate-600 dark:text-slate-400" title={c.headline}>{c.headline || c.job_title}</td>}
                      {has('company') && <td className="px-3 py-2.5">{c.company}</td>}
                      {has('location') && <td className="px-3 py-2.5 text-slate-600">{c.location}</td>}
                      {has('icp') && <td className="px-3 py-2.5"><IcpBadge score={c.icp_score} /></td>}
                      {has('tags') && <td className="px-3 py-2.5"><div className="flex max-w-48 flex-wrap gap-1">{(c.tags || []).slice(0, 3).map((t) => <Badge key={t} color="teal">{t}</Badge>)}</div></td>}
                      {has('connection') && <td className="px-3 py-2.5">{c.connection_status === 'none' ? <span className="text-xs text-slate-400">Not invited</span> : <StatusBadge status={c.connection_status} />}</td>}
                      {has('lead_status') && <td className="px-3 py-2.5"><StatusBadge status={c.lead_status} /></td>}
                      {has('email') && <td className="px-3 py-2.5 text-xs">{c.email ? <span className="group/c inline-flex items-center gap-1">{c.email}{c.email_status === 'guessed' && <span className="text-amber-600">(guessed)</span>}<button title="Copy" className="text-slate-300 hover:text-brand-700" onClick={() => { navigator.clipboard.writeText(c.email); toast('Email copied') }}>⧉</button></span> : <span className="text-slate-300">—</span>}</td>}
                      {has('phone') && <td className="px-3 py-2.5 text-xs">{c.phone ? <span className="inline-flex items-center gap-1">{c.phone}<button title="Copy" className="text-slate-300 hover:text-brand-700" onClick={() => { navigator.clipboard.writeText(c.phone); toast('Phone copied') }}>⧉</button></span> : <span className="text-slate-300">—</span>}</td>}
                      {has('list') && <td className="px-3 py-2.5 text-xs">{c.list?.name || '—'}</td>}
                      {has('campaign') && <td className="px-3 py-2.5 text-xs">{(c.campaign_leads || []).length ? <div className="flex max-w-56 flex-col gap-0.5">{c.campaign_leads.map((cl) => <a key={cl.id} href={`/campaigns/${cl.campaign_id}`} className="truncate hover:text-brand-700" title={cl.campaign?.name}><b>{cl.campaign?.name}</b> <span className="text-slate-500">· {String(cl.status).replace('_', ' ')}</span></a>)}</div> : <span className="text-slate-400">Not in a campaign</span>}</td>}
                      {has('assigned') && <td className="px-3 py-2.5 text-xs">{c.assignee?.name || <span className="text-slate-400">Nobody</span>}</td>}
                      {has('added') && <td className="px-3 py-2.5 text-xs text-slate-500">{fmtDate(c.created_at)}</td>}
                      <td className="px-3 py-2.5 text-right">
                        <Menu trigger={<button className="btn-ghost btn-sm"><MoreHorizontal className="h-4 w-4" /></button>}>
                          <MenuItem onClick={() => setOpenId(c.id)}>View details</MenuItem>
                          <MenuItem onClick={() => { setSelected([c.id]); setCampaignOpen(true) }}>Add to campaign</MenuItem>
                          <MenuItem onClick={() => { setSelected([c.id]); setPipelineOpen(true) }}>Add to pipeline</MenuItem>
                          {c.linkedin_url && <MenuItem onClick={() => window.open(c.linkedin_url, '_blank')}>Open LinkedIn profile</MenuItem>}
                          <MenuItem onClick={async () => { await run(() => post('/contacts/bulk', { ids: [c.id], action: c.blocked ? 'unblock' : 'block' }), c.blocked ? 'Unblocked' : 'Blocked'); load() }}>{c.blocked ? 'Unblock' : 'Block'}</MenuItem>
                          <MenuItem danger onClick={async () => { await run(() => post('/contacts/bulk', { ids: [c.id], action: 'delete' }), 'Deleted'); load() }}>Delete</MenuItem>
                        </Menu>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pagination meta={data} onPage={setPage} />
        </div>
      </div>

      <AddToPipelineModal open={pipelineOpen} ids={selected} onClose={() => setPipelineOpen(false)} onDone={() => { setSelected([]); load() }} />
      <ImportModal open={importOpen} onClose={() => { setImportOpen(false); params.delete('import'); setParams(params) }} defaultListId={String(listId).startsWith('campaign:') ? '' : listId} onDone={(r) => { if (r.list_id) setListId(r.list_id); load() }} />
      <Modal open={assignOpen} onClose={() => setAssignOpen(false)} title={`Assign ${selected.length} lead${selected.length === 1 ? '' : 's'}`} subtitle="They will see these people, and their chats, when they sign in." size="sm">
        <div className="space-y-1">
          {team.map((u) => <button key={u.id} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-ink-800" onClick={async () => { await bulk('assign', { user_id: u.id }); setAssignOpen(false) }}><Avatar name={u.name} /><div><div className="text-sm font-semibold">{u.name}</div><div className="text-xs text-slate-500">{label(u.role)}</div></div></button>)}
          <button className="w-full rounded-xl px-3 py-2 text-left text-sm text-slate-500 hover:bg-slate-50 dark:hover:bg-ink-800" onClick={async () => { await bulk('assign', { user_id: null }); setAssignOpen(false) }}>Take them back (nobody)</button>
        </div>
      </Modal>
      <ContactDrawer id={openId} onClose={() => setOpenId(null)} onChanged={load} />
      <AddToCampaignModal open={campaignOpen} onClose={() => { setCampaignOpen(false); setSelected([]) }} contactIds={selected} />
      <Modal open={!!tagModal} onClose={() => setTagModal(null)} size="sm" title="Tag contacts" footer={<button className="btn-primary" onClick={(e) => { const v = e.currentTarget.closest('.card').querySelector('input').value; if (v) bulk('tag', { tag: v.trim() }); setTagModal(null) }}>Add tag</button>}>
        <input className="input" list="tag-list" placeholder="Tag name" autoFocus /><datalist id="tag-list">{tags.map((t) => <option key={t} value={t} />)}</datalist>
      </Modal>
      <Modal open={moveOpen} onClose={() => setMoveOpen(false)} size="sm" title="Move to list">
        <div className="space-y-1">{lists.map((l) => <button key={l.id} className="btn-secondary w-full justify-start" onClick={() => { bulk('move', { list_id: l.id }); setMoveOpen(false) }}>{l.name}</button>)}</div>
      </Modal>
      <Confirm open={confirmDel} onClose={() => setConfirmDel(false)} danger busy={busy} title={`Delete ${selected.length} contacts?`} text="They will be removed from all lists and campaigns. This cannot be undone." confirmLabel="Delete" onConfirm={async () => { await bulk('delete'); setConfirmDel(false); toast('Deleted') }} />
    </div>
  )
}
