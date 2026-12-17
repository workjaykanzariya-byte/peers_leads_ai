import { useRef, useState } from 'react'
import { Users, Plus, Upload, Download, Search, Trash2, PhoneOff } from 'lucide-react'
import { del, download, get, post, put, qs, timeAgo, upload } from '../lib/api'
import { Badge, Drawer, Empty, Field, Loading, Modal, PageHeader, Pagination, Toggle, useAction, useLoad } from '../components/ui'

export default function Contacts() {
  const [f, setF] = useState({ search: '', tag: '', dnc: '', page: 1 })
  const { data, loading, reload } = useLoad(() => get('/contacts' + qs(f)), [JSON.stringify(f)])
  const [edit, setEdit] = useState(null)
  const [run] = useAction()
  const file = useRef(null)
  const importCsv = async (e) => {
    const x = e.target.files[0]; e.target.value = ''
    if (!x) return
    const fd = new FormData(); fd.append('file', x)
    await run(() => upload('/contacts/import', fd), (r) => `${r.imported} contacts imported`)
    reload()
  }
  return (
    <div>
      <PageHeader icon={Users} title="Contacts" subtitle="People your agents talk to. Each keeps a memory across calls and chats." actions={<>
        <input ref={file} type="file" accept=".csv" className="hidden" onChange={importCsv} />
        <button className="btn-secondary" onClick={() => file.current.click()}><Upload className="h-4 w-4" />Import CSV</button>
        <button className="btn-secondary" onClick={() => download('/contacts/export', 'peers-ai-contacts.csv')}><Download className="h-4 w-4" />Export</button>
        <button className="btn-primary" onClick={() => setEdit({ tags: [] })}><Plus className="h-4 w-4" />Add contact</button>
      </>} />
      <div className="card">
        <div className="flex flex-wrap gap-2 border-b border-slate-100 p-3 dark:border-ink-800">
          <div className="relative w-64"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input className="input pl-9" placeholder="Name, phone or email" value={f.search} onChange={(e) => setF({ ...f, search: e.target.value, page: 1 })} /></div>
          <input className="input w-40" placeholder="Tag" value={f.tag} onChange={(e) => setF({ ...f, tag: e.target.value, page: 1 })} />
          <select className="input w-40" value={f.dnc} onChange={(e) => setF({ ...f, dnc: e.target.value, page: 1 })}><option value="">Everyone</option><option value="1">Do not call</option><option value="0">Can be called</option></select>
        </div>
        {loading ? <Loading /> : !data?.data?.length ? <Empty icon={Users} title="No contacts yet" text="Import a CSV with a phone column, or add people one by one." /> : (
          <>
            <table className="table">
              <thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>Tags</th><th>Conversations</th><th>Last</th></tr></thead>
              <tbody>{data.data.map((c) => (
                <tr key={c.id} className="cursor-pointer" onClick={() => get(`/contacts/${c.id}`).then(setEdit)}>
                  <td className="font-medium">{[c.first_name, c.last_name].filter(Boolean).join(' ') || '—'}{c.do_not_call && <Badge color="red" className="ml-1">Do not call</Badge>}</td>
                  <td className="text-xs">{c.phone}</td>
                  <td className="text-xs">{c.email || '—'}</td>
                  <td>{(c.tags || []).map((t) => <Badge key={t} className="mr-1">{t}</Badge>)}</td>
                  <td className="text-xs">{c.calls_count}</td>
                  <td className="text-xs text-slate-500">{c.calls_max_created_at ? timeAgo(c.calls_max_created_at) : '—'}</td>
                </tr>
              ))}</tbody>
            </table>
            <Pagination meta={data} onPage={(p) => setF({ ...f, page: p })} />
          </>
        )}
      </div>
      <ContactDrawer c={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload() }} />
    </div>
  )
}

function ContactDrawer({ c, onClose, onSaved }) {
  const [f, setF] = useState(null)
  const [run, busy] = useAction()
  if (c && (!f || f._for !== c)) setF({ ...c, _for: c })
  if (!c || !f) return null
  const close = () => { setF(null); onClose() }
  const body = { phone: f.phone, first_name: f.first_name, last_name: f.last_name, email: f.email || null, tags: f.tags || [], do_not_call: !!f.do_not_call, memory: f.memory, external_id: f.external_id }
  const save = () => run(() => (c.id ? put(`/contacts/${c.id}`, body) : post('/contacts', body)), 'Saved').then(() => { setF(null); onSaved() })
  return (
    <Drawer open onClose={close} title={c.id ? 'Contact' : 'Add contact'}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="First name"><input className="input" value={f.first_name || ''} onChange={(e) => setF({ ...f, first_name: e.target.value })} /></Field>
        <Field label="Last name"><input className="input" value={f.last_name || ''} onChange={(e) => setF({ ...f, last_name: e.target.value })} /></Field>
        <Field label="Phone"><input className="input" value={f.phone || ''} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="+91 98xxxxxxxx" /></Field>
        <Field label="Email"><input className="input" value={f.email || ''} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Tags (comma separated)" className="col-span-2"><input className="input" defaultValue={(f.tags || []).join(', ')} onBlur={(e) => setF({ ...f, tags: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} /></Field>
        <Field label="Your own ID (from your CRM)"><input className="input" value={f.external_id || ''} onChange={(e) => setF({ ...f, external_id: e.target.value })} /></Field>
        <div className="flex items-end pb-2"><Toggle checked={!!f.do_not_call} onChange={(v) => setF({ ...f, do_not_call: v })} label="Do not call" /></div>
        <Field label="What the agents remember" className="col-span-2" hint="Updated by AI after each conversation. You can edit it."><textarea className="input" rows={4} value={f.memory || ''} onChange={(e) => setF({ ...f, memory: e.target.value })} /></Field>
        {Object.keys(f.fields || {}).length > 0 && <div className="col-span-2 text-xs">{Object.entries(f.fields).map(([k, v]) => <div key={k}><span className="text-slate-400">{k}:</span> {String(v)}</div>)}</div>}
      </div>
      <div className="mt-4 flex gap-2"><button className="btn-primary" disabled={busy} onClick={save}>Save</button>{c.id && <button className="btn-ghost text-rose-600" onClick={() => run(() => del(`/contacts/${c.id}`), 'Deleted').then(() => { setF(null); onSaved() })}><Trash2 className="h-4 w-4" />Delete</button>}</div>
      {c.calls?.length > 0 && <div className="mt-6"><div className="mb-2 font-semibold">Conversations</div>{c.calls.map((x) => <div key={x.id} className="mb-2 rounded-xl border border-slate-200 p-2 text-xs dark:border-ink-800"><div className="flex justify-between text-slate-500"><span>{x.channel.replace('_', ' ')}</span><span>{timeAgo(x.created_at)}</span></div>{x.analysis?.summary}</div>)}</div>}
      {c.do_not_call && <p className="mt-3 flex items-center gap-1 text-xs text-rose-600"><PhoneOff className="h-3.5 w-3.5" />The dialer skips this person.</p>}
    </Drawer>
  )
}
