import { useEffect, useState } from 'react'
import { Network, RefreshCw, Clock, Download, Search, Undo2, Send } from 'lucide-react'
import { get, post, qs, download, fmtDate, fullName } from '../lib/api'
import { Avatar, Badge, Empty, Loading, PageHeader, Pagination, cx, useAction, useToast } from '../components/ui'
import ContactDrawer from '../components/ContactDrawer'
import { AddToCampaignModal } from './Contacts'

export default function Connections() {
  const [view, setView] = useState('connected')
  const [accounts, setAccounts] = useState([])
  const [accountId, setAccountId] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [selected, setSelected] = useState([])
  const [openId, setOpenId] = useState(null)
  const [campaignOpen, setCampaignOpen] = useState(false)
  const [run, busy] = useAction()
  const toast = useToast()
  const [syncing, setSyncing] = useState(false)

  useEffect(() => { get('/linkedin-accounts').then(setAccounts) }, [])
  const params = { connection_status: view, account_id: accountId, search, page, sort: view === 'connected' ? 'connected_at' : 'created_at', per_page: 25 }
  const load = async () => setData(await get(`/contacts${qs(params)}`))
  useEffect(() => { const t = setTimeout(load, search ? 250 : 0); return () => clearTimeout(t) }, [view, accountId, search, page])
  useEffect(() => setSelected([]), [view, accountId])

  const sync = async () => {
    const acc = accountId || accounts[0]?.id
    if (!acc) return
    const r = await run(() => post('/connections/sync', { account_id: acc }), (r) => r.background ? 'Reading your real connections from LinkedIn. This takes 1–2 minutes.' : `Synced ${r.synced} sample connections (simulated account)`)
    if (!r?.background) { load(); return }
    setSyncing(true)
    const until = Date.now() + 10 * 60 * 1000
    const tick = async () => {
      const a = await get(`/linkedin-accounts/${acc}`).catch(() => null)
      const t = a?.task
      if (t?.task === 'sync_connections' && t.status !== 'running') {
        setSyncing(false); load(); get('/linkedin-accounts').then(setAccounts)
        toast(t.message, t.status === 'error' ? 'error' : undefined); return
      }
      if (Date.now() < until) setTimeout(tick, 4000); else setSyncing(false)
    }
    setTimeout(tick, 4000)
  }
  const rows = data?.data || []

  return (
    <div className="mx-auto max-w-[1400px]">
      <PageHeader icon={Network} title="Connections" subtitle="Your 1st-degree network and the invitations still waiting for an answer."
        actions={<>
          <button className="btn-primary" disabled={busy || syncing || !accounts.length} onClick={sync}><RefreshCw className={cx('h-4 w-4', (busy || syncing) && 'animate-spin')} />{syncing ? 'Syncing from LinkedIn…' : 'Sync connections'}</button>
          <button className={cx('btn-secondary', view === 'pending' && 'border-amber-300 text-amber-700')} onClick={() => { setView(view === 'pending' ? 'connected' : 'pending'); setPage(1) }}><Clock className="h-4 w-4" />Pending requests</button>
          <button className="btn-secondary" onClick={() => download(`/contacts/export${qs({ connection_status: view, account_id: accountId })}`, `${view}-connections.csv`)}><Download className="h-4 w-4" />Export</button>
        </>} />
      <div className="flex gap-5">
        <div className="card w-60 shrink-0 self-start p-3">
          <div className="mb-2 px-1 text-sm font-bold">Accounts</div>
          <button onClick={() => setAccountId('')} className={cx('mb-0.5 w-full rounded-lg px-2.5 py-2 text-left text-sm font-medium', !accountId ? 'bg-brand-50 text-brand-800 dark:bg-ink-800' : 'hover:bg-slate-50 dark:hover:bg-ink-800')}>All connections</button>
          {accounts.map((a) => (
            <button key={a.id} onClick={() => setAccountId(a.id)} className={cx('mb-0.5 flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm', accountId === a.id ? 'bg-brand-50 text-brand-800 dark:bg-ink-800' : 'hover:bg-slate-50 dark:hover:bg-ink-800')}>
              <span className="truncate">{a.name}</span><span className="text-xs text-slate-400">{a.stats.connections}</span>
            </button>
          ))}
        </div>
        <div className="card min-w-0 flex-1">
          <div className="flex items-center gap-2 border-b border-slate-100 p-3 dark:border-ink-800">
            <div className="relative flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input className="input pl-9" placeholder="Search by name or headline…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} /></div>
            <Badge color={view === 'pending' ? 'amber' : 'green'}>{view === 'pending' ? 'Pending invitations' : 'Connected'}</Badge>
          </div>
          {selected.length > 0 && (
            <div className="flex items-center gap-2 border-b border-brand-100 bg-brand-50 px-3 py-2 text-sm dark:bg-ink-800/60">
              <b>{selected.length} selected</b>
              {view === 'pending' ? (
                <button className="btn-secondary btn-sm" disabled={busy} onClick={async () => { await run(() => post('/connections/withdraw', { ids: selected }), (r) => `Withdrew ${r.withdrawn} invitations`); setSelected([]); load() }}><Undo2 className="h-3.5 w-3.5" />Withdraw invitations</button>
              ) : (
                <button className="btn-primary btn-sm" onClick={() => setCampaignOpen(true)}><Send className="h-3.5 w-3.5" />Add to message campaign</button>
              )}
            </div>
          )}
          {!data ? <Loading /> : rows.length === 0 ? (
            <Empty title={view === 'pending' ? 'No pending invitations' : 'No connections yet'} text={view === 'pending' ? 'Invitations sent by campaigns show here until they are accepted or withdrawn.' : 'Sync your connections from LinkedIn, or wait for invitations to be accepted.'} />
          ) : (
            <table className="w-full text-sm">
              <thead className="table-head"><tr>
                <th className="w-10 px-3 py-2.5"><input type="checkbox" checked={rows.every((r) => selected.includes(r.id))} onChange={() => setSelected(rows.every((r) => selected.includes(r.id)) ? [] : rows.map((r) => r.id))} /></th>
                <th className="px-3 py-2.5">Name</th><th className="px-3 py-2.5">Headline</th>
                <th className="px-3 py-2.5">{view === 'pending' ? 'Invited' : 'Connected'}</th><th className="px-3 py-2.5">Tags</th>
              </tr></thead>
              <tbody>{rows.map((c) => (
                <tr key={c.id} className="table-row">
                  <td className="px-3 py-2.5"><input type="checkbox" checked={selected.includes(c.id)} onChange={() => setSelected(selected.includes(c.id) ? selected.filter((x) => x !== c.id) : [...selected, c.id])} /></td>
                  <td className="px-3 py-2.5"><button className="flex items-center gap-2.5 font-semibold hover:text-brand-700" onClick={() => setOpenId(c.id)}><Avatar name={fullName(c)} />{fullName(c)}</button></td>
                  <td className="max-w-md truncate px-3 py-2.5 text-slate-600">{c.headline}</td>
                  <td className="px-3 py-2.5 text-xs text-slate-500">{fmtDate(view === 'pending' ? c.invited_at : c.connected_at)}</td>
                  <td className="px-3 py-2.5"><div className="flex flex-wrap gap-1">{(c.tags || []).slice(0, 3).map((t) => <Badge key={t} color="teal">{t}</Badge>)}</div></td>
                </tr>
              ))}</tbody>
            </table>
          )}
          <Pagination meta={data} onPage={setPage} />
        </div>
      </div>
      <ContactDrawer id={openId} onClose={() => setOpenId(null)} onChanged={load} />
      <AddToCampaignModal open={campaignOpen} onClose={() => { setCampaignOpen(false); setSelected([]) }} contactIds={selected} />
    </div>
  )
}
