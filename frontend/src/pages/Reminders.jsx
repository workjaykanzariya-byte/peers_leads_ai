import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlarmClock, Search, Check, Trash2, Pencil, Send, MessageSquare } from 'lucide-react'
import { get, put, del, qs, fmtDateTime, fullName } from '../lib/api'
import { Avatar, Badge, Empty, Loading, Modal, PageHeader, Segmented, cx, useAction } from '../components/ui'

export default function Reminders() {
  const [status, setStatus] = useState('pending')
  const [search, setSearch] = useState('')
  const [rows, setRows] = useState(null)
  const [edit, setEdit] = useState(null)
  const [run, busy] = useAction()
  const load = async () => setRows(await get(`/reminders${qs({ status, search })}`))
  useEffect(() => { const t = setTimeout(load, search ? 250 : 0); return () => clearTimeout(t) }, [status, search])
  const now = Date.now()

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Reminders" subtitle="Follow-ups you set for yourself and messages scheduled to send later. Out-of-office replies create one automatically." icon={AlarmClock} />
      <div className="card mb-4 flex flex-wrap items-center gap-3 p-3">
        <Segmented value={status} onChange={setStatus} options={[{ value: 'pending', label: 'Upcoming' }, { value: 'done', label: 'Done' }, { value: 'sent', label: 'Sent' }, { value: 'all', label: 'All' }]} />
        <div className="relative min-w-52 flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input className="input pl-9" placeholder="Search by lead name" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <span className="text-xs text-slate-500">Add new reminders from a conversation in the Inbox.</span>
      </div>
      <div className="card overflow-hidden">
        {!rows ? <Loading /> : rows.length === 0 ? <Empty icon={AlarmClock} title="Nothing scheduled" text="Open a conversation and use the clock button to set a reminder or schedule a message." /> : (
          <table className="table">
            <thead><tr><th>Lead</th><th>Type</th><th>Details</th><th>When</th><th>Status</th><th className="text-right">Actions</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const overdue = r.status === 'pending' && new Date(r.scheduled_for).getTime() < now
                return (
                  <tr key={r.id}>
                    <td><div className="flex items-center gap-2"><Avatar name={fullName(r.contact)} /><div><div className="font-semibold">{fullName(r.contact)}</div><div className="text-xs text-slate-500">{r.contact?.company}</div></div></div></td>
                    <td>{r.type === 'scheduled_message' ? <Badge color="violet"><Send className="h-3 w-3" />Scheduled message</Badge> : <Badge color="blue"><AlarmClock className="h-3 w-3" />Reminder</Badge>}</td>
                    <td className="max-w-sm"><div className="line-clamp-2 text-sm">{r.details || <span className="text-slate-400">No details</span>}</div></td>
                    <td className={cx('whitespace-nowrap text-sm', overdue && 'font-semibold text-red-600')}>{fmtDateTime(r.scheduled_for)}{overdue && ' · overdue'}</td>
                    <td><Badge color={r.status === 'pending' ? 'amber' : r.status === 'cancelled' ? 'gray' : 'green'}>{r.status}</Badge></td>
                    <td className="text-right whitespace-nowrap">
                      {r.conversation_id && <Link className="btn-ghost btn-sm" to={`/inbox?c=${r.conversation_id}`} title="Open conversation"><MessageSquare className="h-4 w-4" /></Link>}
                      {r.status === 'pending' && <>
                        <button className="btn-ghost btn-sm" title="Edit" onClick={() => setEdit({ ...r, scheduled_for: toLocal(r.scheduled_for) })}><Pencil className="h-4 w-4" /></button>
                        {r.type === 'reminder' && <button className="btn-ghost btn-sm text-green-700" title="Mark done" onClick={async () => { await run(() => put(`/reminders/${r.id}`, { status: 'done' }), 'Marked as done'); load() }}><Check className="h-4 w-4" /></button>}
                      </>}
                      <button className="btn-ghost btn-sm text-red-600" title="Delete" onClick={async () => { await run(() => del(`/reminders/${r.id}`), 'Deleted'); load() }}><Trash2 className="h-4 w-4" /></button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title="Edit" size="sm" footer={<button className="btn-primary" disabled={busy} onClick={async () => { await run(() => put(`/reminders/${edit.id}`, { details: edit.details, scheduled_for: new Date(edit.scheduled_for).toISOString() }), 'Saved'); setEdit(null); load() }}>Save</button>}>
        {edit && <div className="space-y-3">
          <input type="datetime-local" className="input" value={edit.scheduled_for} onChange={(e) => setEdit({ ...edit, scheduled_for: e.target.value })} />
          <textarea className="input min-h-24" value={edit.details || ''} onChange={(e) => setEdit({ ...edit, details: e.target.value })} />
        </div>}
      </Modal>
    </div>
  )
}

function toLocal(d) {
  const x = new Date(d)
  x.setMinutes(x.getMinutes() - x.getTimezoneOffset())
  return x.toISOString().slice(0, 16)
}
