import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ListChecks, Plus, ArrowLeft, PhoneOutgoing, Trash2, Pencil } from 'lucide-react'
import { del, get, put } from '../lib/api'
import { Empty, Field, Loading, Modal, PageHeader, Spinner, useAction, useLoad } from '../components/ui'
import { LeadTable, NewListModal } from './Leads'
import { LEAD } from '../lib/leads'

export default function Lists() {
  const { id } = useParams()
  return id ? <ListView id={id} /> : <AllLists />
}

/** A small bar that shows how the people in a list answered. */
export function ResultBar({ statuses = {}, total }) {
  const parts = ['interested', 'call_back', 'not_interested', 'do_not_call', 'wrong_number', 'no_answer', 'unclear']
  const color = { interested: 'bg-emerald-500', call_back: 'bg-amber-400', not_interested: 'bg-rose-400', do_not_call: 'bg-rose-700', wrong_number: 'bg-slate-400', no_answer: 'bg-sky-400', unclear: 'bg-violet-400' }
  if (!total) return <span className="text-xs text-slate-400">Empty</span>
  return (
    <div className="flex h-2 w-40 overflow-hidden rounded-full bg-slate-100 dark:bg-ink-800" title={parts.filter((p) => statuses[p]).map((p) => `${LEAD[p].label}: ${statuses[p]}`).join(', ') || 'Nobody called yet'}>
      {parts.map((p) => statuses[p] ? <div key={p} className={color[p]} style={{ width: `${(statuses[p] / total) * 100}%` }} /> : null)}
    </div>
  )
}

function AllLists() {
  const { data, loading, reload } = useLoad(() => get('/lists'), [])
  const [create, setCreate] = useState(false)
  const nav = useNavigate()
  if (loading) return <Loading />
  return (
    <div>
      <PageHeader icon={ListChecks} title="Lists" subtitle="Groups of people to call, for example everyone from one event. One person can be in many lists." actions={<button className="btn-primary" onClick={() => setCreate(true)}><Plus className="h-4 w-4" />New list</button>} />
      <div className="card">
        {!data?.length ? <Empty icon={ListChecks} title="No lists yet" text="Make a list, then paste numbers or import a CSV file into it. A campaign can call everyone in a list." action={<button className="btn-primary" onClick={() => setCreate(true)}><Plus className="h-4 w-4" />New list</button>} /> : (
          <table className="table">
            <thead><tr><th>List</th><th>People</th><th>Interested</th><th>Not called yet</th><th>How they answered</th><th /></tr></thead>
            <tbody>{data.map((l) => (
              <tr key={l.id} className="cursor-pointer" onClick={() => nav(`/lists/${l.id}`)}>
                <td><div className="font-semibold">{l.name}</div>{l.description && <div className="text-xs text-slate-500">{l.description}</div>}</td>
                <td className="tabular-nums">{l.contacts_count}</td>
                <td className="tabular-nums text-emerald-700 dark:text-emerald-300">{l.statuses?.interested || 0}</td>
                <td className="tabular-nums">{l.statuses?.new || 0}</td>
                <td><ResultBar statuses={l.statuses} total={l.contacts_count} /></td>
                <td onClick={(e) => e.stopPropagation()}><button className="btn-secondary btn-sm" disabled={!l.contacts_count} onClick={() => nav('/campaigns/new', { state: { list_ids: [l.id], label: `the list "${l.name}"` } })}><PhoneOutgoing className="h-3.5 w-3.5" />Call this list</button></td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
      <NewListModal open={create} onClose={() => setCreate(false)} onSaved={(l) => { setCreate(false); nav(`/lists/${l.id}`) }} />
    </div>
  )
}

function ListView({ id }) {
  const { data: l, loading, reload } = useLoad(() => get(`/lists/${id}`), [id])
  const [edit, setEdit] = useState(null)
  const [run, busy] = useAction()
  const nav = useNavigate()
  if (loading || !l) return <Loading />
  return (
    <div>
      <button className="btn-ghost btn-sm mb-2" onClick={() => nav('/lists')}><ArrowLeft className="h-4 w-4" />All lists</button>
      <PageHeader icon={ListChecks} title={l.name} subtitle={`${l.contacts_count} people${l.description ? ` · ${l.description}` : ''}`} actions={<>
        <button className="btn-primary" disabled={!l.contacts_count} onClick={() => nav('/campaigns/new', { state: { list_ids: [l.id], label: `the list "${l.name}"` } })}><PhoneOutgoing className="h-4 w-4" />Call this list</button>
        <button className="btn-secondary" onClick={() => setEdit({ name: l.name, description: l.description || '' })}><Pencil className="h-4 w-4" />Rename</button>
        <button className="btn-ghost" title="Delete list" onClick={() => confirm('Delete this list? The people stay in Leads.') && run(() => del(`/lists/${id}`), 'List deleted').then(() => nav('/lists'))}><Trash2 className="h-4 w-4" /></button>
      </>} />
      <LeadTable listId={id} compact />
      {edit && (
        <Modal open onClose={() => setEdit(null)} title="Rename list" footer={<><button className="btn-secondary" onClick={() => setEdit(null)}>Cancel</button><button className="btn-primary" disabled={busy || !edit.name} onClick={() => run(() => put(`/lists/${id}`, edit), 'Saved').then(() => { setEdit(null); reload() })}>{busy && <Spinner />}Save</button></>}>
          <div className="space-y-3">
            <Field label="Name"><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="About this list"><input className="input" value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </div>
  )
}
