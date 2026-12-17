import { useState } from 'react'
import { Phone, Plus, Trash2, PlugZap, PhoneOutgoing, Pencil, Info } from 'lucide-react'
import { del, get, post, put } from '../lib/api'
import { Badge, Confirm, Empty, Field, Loading, Modal, PageHeader, Spinner, useAction, useLoad, useToast } from '../components/ui'

export const PROVIDERS = {
  exotel: { name: 'Exotel', note: 'Indian numbers, low cost', fields: [['account_sid', 'Account SID'], ['api_key', 'API key'], ['api_token', 'API token', true], ['subdomain', 'API subdomain (api.exotel.com or api.in.exotel.com)'], ['app_id', 'Voicebot app (flow) ID']] },
  plivo: { name: 'Plivo', note: 'Indian and global numbers', fields: [['auth_id', 'Auth ID'], ['auth_token', 'Auth token', true]] },
  twilio: { name: 'Twilio', note: 'Global, easy to start', fields: [['account_sid', 'Account SID'], ['auth_token', 'Auth token', true]] },
  telnyx: { name: 'Telnyx', note: 'Global, low cost', fields: [['api_key', 'API key', true], ['connection_id', 'Connection ID']] },
  vonage: { name: 'Vonage', note: 'Global', fields: [['api_key', 'API key'], ['api_secret', 'API secret', true], ['application_id', 'Application ID']] },
  sip: { name: 'Any SIP trunk', note: 'Bring your own carrier', fields: [['termination_uri', 'Termination URI (e.g. sip.yourcarrier.com)'], ['sip_username', 'SIP username'], ['sip_password', 'SIP password', true], ['transport', 'Transport (udp, tcp or tls)']] },
}

export default function PhoneNumbers() {
  const { data, loading, reload } = useLoad(() => get('/phone-numbers'), [])
  const { data: agentsData } = useLoad(() => get('/agents'), [])
  const [edit, setEdit] = useState(null)
  const [dial, setDial] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const [run, busy] = useAction()
  const toast = useToast()
  const agents = (agentsData?.agents || []).filter((a) => a.channel === 'voice')
  if (loading) return <Loading />
  const test = (p) => run(() => post(`/phone-numbers/${p.id}/test`)).then((r) => toast(r.message, r.ok ? 'success' : 'error'))
  const assign = (p, key, v) => run(() => put(`/phone-numbers/${p.id}`, { [key]: v ? Number(v) : null }), 'Saved').then(reload)
  return (
    <div>
      <PageHeader icon={Phone} title="Phone numbers" subtitle="Connect numbers from your calling provider and pick which agent answers or calls." actions={<button className="btn-primary" onClick={() => setEdit({ provider: 'exotel', credentials: {} })}><Plus className="h-4 w-4" />Connect a number</button>} />
      <div className="mb-4 flex items-start gap-2 rounded-xl bg-sky-50 p-3 text-sm text-sky-800 dark:bg-sky-900/20 dark:text-sky-200"><Info className="mt-0.5 h-4 w-4 shrink-0" />You buy the number from your provider (Exotel, Plivo, Twilio or any SIP carrier) and connect it here. Real phone calls also need the voice service set up in Settings, Calling. Until then, test agents with the browser call on each agent.</div>
      <div className="card">
        {!data.length ? <Empty icon={Phone} title="No phone numbers yet" text="Connect a number to let agents take calls and call your contacts." action={<button className="btn-primary" onClick={() => setEdit({ provider: 'exotel', credentials: {} })}><Plus className="h-4 w-4" />Connect a number</button>} /> : (
          <table className="table">
            <thead><tr><th>Number</th><th>Provider</th><th>Answers calls</th><th>Makes calls</th><th>Dialer</th><th /></tr></thead>
            <tbody>{data.map((p) => (
              <tr key={p.id}>
                <td><div className="font-semibold">{p.number}</div><div className="text-xs text-slate-500">{p.nickname}</div></td>
                <td><Badge color="teal">{PROVIDERS[p.provider]?.name || p.provider}</Badge>{!p.has_credentials && <div className="text-[11px] text-amber-600">Login details missing</div>}</td>
                <td><select className="input h-8 w-44 py-1 text-xs" value={p.inbound_agent_id || ''} onChange={(e) => assign(p, 'inbound_agent_id', e.target.value)}><option value="">No agent</option>{agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></td>
                <td><select className="input h-8 w-44 py-1 text-xs" value={p.outbound_agent_id || ''} onChange={(e) => assign(p, 'outbound_agent_id', e.target.value)}><option value="">No agent</option>{agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></td>
                <td className="text-xs">{p.campaigns?.length ? p.campaigns.join(', ') : <span className="text-slate-400">—</span>}</td>
                <td className="whitespace-nowrap text-right">
                  <button className="btn-ghost btn-sm" title="Check the login" disabled={busy} onClick={() => test(p)}><PlugZap className="h-3.5 w-3.5" />Test</button>
                  <button className="btn-ghost btn-sm" title="Call a number" onClick={() => setDial(p)}><PhoneOutgoing className="h-3.5 w-3.5" /></button>
                  <button className="btn-ghost btn-sm" title="Edit" onClick={() => setEdit({ ...p, credentials: {} })}><Pencil className="h-3.5 w-3.5" /></button>
                  <button className="btn-ghost btn-sm" title="Remove" onClick={() => setConfirm(p)}><Trash2 className="h-3.5 w-3.5" /></button>
                </td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
      <NumberModal value={edit} onClose={() => setEdit(null)} onSaved={reload} agents={agents} />
      <DialModal phone={dial} agents={agents} onClose={() => setDial(null)} />
      <Confirm open={!!confirm} danger title="Remove number?" text={`${confirm?.number} will be disconnected from Peers AI. It stays in your provider account.`} confirmLabel="Remove" onClose={() => setConfirm(null)} onConfirm={() => run(() => del(`/phone-numbers/${confirm.id}`), 'Removed').then(() => { setConfirm(null); reload() })} />
    </div>
  )
}

function NumberModal({ value, onClose, onSaved, agents }) {
  const [f, setF] = useState(null)
  const [run, busy] = useAction()
  if (value && (!f || f._for !== value)) setF({ ...value, _for: value })
  if (!value || !f) return null
  const prov = PROVIDERS[f.provider]
  const save = () => {
    const body = { number: f.number, nickname: f.nickname, provider: f.provider, credentials: f.credentials, inbound_agent_id: f.inbound_agent_id || null, outbound_agent_id: f.outbound_agent_id || null }
    return run(() => (f.id ? put(`/phone-numbers/${f.id}`, body) : post('/phone-numbers', body)), 'Saved').then(() => { onSaved(); onClose(); setF(null) })
  }
  return (
    <Modal open onClose={() => { onClose(); setF(null) }} size="lg" title={f.id ? 'Edit number' : 'Connect a number'} subtitle="Login details are stored encrypted."
      footer={<><button className="btn-secondary" onClick={() => { onClose(); setF(null) }}>Cancel</button><button className="btn-primary" disabled={busy || !f.number} onClick={save}>{busy && <Spinner />}Save</button></>}>
      <div className="mb-4 grid grid-cols-3 gap-2">
        {Object.entries(PROVIDERS).map(([k, p]) => <button key={k} onClick={() => setF({ ...f, provider: k })} className={`rounded-xl border p-2.5 text-left ${f.provider === k ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30' : 'border-slate-200 hover:bg-slate-50 dark:border-ink-800 dark:hover:bg-ink-800'}`}><div className="text-sm font-semibold">{p.name}</div><div className="text-[11px] text-slate-500">{p.note}</div></button>)}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Phone number"><input className="input" value={f.number || ''} onChange={(e) => setF({ ...f, number: e.target.value })} placeholder="+91 79 4xxx xxxx" /></Field>
        <Field label="Nickname"><input className="input" value={f.nickname || ''} onChange={(e) => setF({ ...f, nickname: e.target.value })} placeholder="Sales line" /></Field>
        {prov.fields.map(([k, l, secret]) => <Field key={k} label={l}><input className="input" type={secret ? 'password' : 'text'} autoComplete="off" value={f.credentials?.[k] || ''} onChange={(e) => setF({ ...f, credentials: { ...f.credentials, [k]: e.target.value } })} placeholder={f.id ? 'Leave empty to keep the saved value' : ''} /></Field>)}
        <Field label="Agent that answers calls"><select className="input" value={f.inbound_agent_id || ''} onChange={(e) => setF({ ...f, inbound_agent_id: e.target.value })}><option value="">No agent</option>{agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
        <Field label="Agent that makes calls"><select className="input" value={f.outbound_agent_id || ''} onChange={(e) => setF({ ...f, outbound_agent_id: e.target.value })}><option value="">No agent</option>{agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
      </div>
    </Modal>
  )
}

function DialModal({ phone, agents, onClose }) {
  const [to, setTo] = useState('')
  const [agent, setAgent] = useState('')
  const [run, busy] = useAction()
  const toast = useToast()
  if (!phone) return null
  return (
    <Modal open onClose={onClose} size="sm" title={`Call from ${phone.number}`} footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !to} onClick={() => run(() => post(`/phone-numbers/${phone.id}/call`, { to, agent_id: agent ? Number(agent) : null })).then((r) => { toast(r.message, r.ok ? 'success' : 'error'); if (r.ok) onClose() })}>{busy && <Spinner />}<PhoneOutgoing className="h-4 w-4" />Call now</button></>}>
      <div className="space-y-3">
        <Field label="Number to call"><input className="input" autoFocus value={to} onChange={(e) => setTo(e.target.value)} placeholder="+91 98xxxxxxxx" /></Field>
        <Field label="Agent"><select className="input" value={agent || phone.outbound_agent_id || ''} onChange={(e) => setAgent(e.target.value)}><option value="">Choose</option>{agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
        <p className="text-xs text-slate-500">This places a real phone call through your provider.</p>
      </div>
    </Modal>
  )
}
