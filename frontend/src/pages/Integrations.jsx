import { useEffect, useState } from 'react'
import { Plug, Webhook, Database, Building2, CheckCircle2, Trash2, Zap, KeyRound } from 'lucide-react'
import { Slack } from '../components/icons'
import { Link } from 'react-router-dom'
import { get, post, del, timeAgo } from '../lib/api'
import { useAuth } from '../lib/auth'
import { Badge, Confirm, Field, Loading, Modal, PageHeader, Toggle, cx, useAction, useToast } from '../components/ui'

const PROVIDERS = [
  { key: 'slack', name: 'Slack', icon: Slack, color: 'bg-violet-50 text-violet-700', text: 'Get a message in a Slack channel when a lead replies or shows interest.', fields: [['webhook_url', 'Incoming webhook URL', 'https://hooks.slack.com/services/…', 'In Slack: Apps → Incoming Webhooks → Add to a channel, then copy the URL.']] },
  { key: 'hubspot', name: 'HubSpot', icon: Database, color: 'bg-orange-50 text-orange-700', text: 'Create or update the HubSpot contact when a lead replies, with their LinkedIn URL and status.', fields: [['token', 'Private app access token', 'pat-…', 'HubSpot: Settings → Integrations → Private apps → create one with contacts read/write scope.']] },
  { key: 'webhook', name: 'Webhook', icon: Webhook, color: 'bg-sky-50 text-sky-700', text: 'Send events as JSON to any URL, such as n8n, Zapier or Make, to build your own automations.', fields: [['url', 'Webhook URL', 'https://…', 'We POST {event, data, sent_at} to this URL.']], events: true },
  { key: 'zoho', name: 'Zoho CRM', icon: Building2, color: 'bg-red-50 text-red-700', text: 'Planned. Use the webhook with Zoho Flow for now.', fields: [], soon: true },
]
const EVENTS = [['reply.received', 'A lead replies'], ['lead.interested', 'A lead is interested']]

export default function Integrations() {
  const { user } = useAuth()
  const admin = ['owner', 'admin'].includes(user?.role)
  const [rows, setRows] = useState(null)
  const [edit, setEdit] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const [run, busy] = useAction()
  const toast = useToast()
  const load = async () => setRows(await get('/integrations'))
  useEffect(() => { load() }, [])
  if (!rows) return <Loading />
  const byKey = Object.fromEntries(rows.map((r) => [r.provider, r]))

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Integrations" subtitle="Connect Peers Leads to the tools your team already uses." icon={Plug} />
      <div className="grid gap-4 md:grid-cols-2">
        {PROVIDERS.map((p) => {
          const i = byKey[p.key]
          return (
            <div key={p.key} className="card flex flex-col p-5">
              <div className="flex items-start gap-3">
                <div className={cx('grid h-11 w-11 place-items-center rounded-xl', p.color)}><p.icon className="h-5 w-5" /></div>
                <div className="flex-1"><div className="flex items-center gap-2 font-bold">{p.name}{i && (i.enabled ? <Badge color="green"><CheckCircle2 className="h-3 w-3" />Connected</Badge> : <Badge color="gray">Off</Badge>)}{p.soon && <Badge color="gray">Coming later</Badge>}</div><p className="mt-1 text-sm text-slate-500">{p.text}</p></div>
              </div>
              {i && <div className="mt-3 space-y-0.5 rounded-xl bg-slate-50 p-3 font-mono text-[11px] text-slate-500 dark:bg-ink-950">{Object.entries(i.summary || {}).map(([k, v]) => <div key={k} className="truncate">{k}: {Array.isArray(v) ? v.join(', ') || 'all' : String(v)}</div>)}{i.last_synced_at && <div>last test OK {timeAgo(i.last_synced_at)}</div>}</div>}
              <div className="mt-4 flex flex-1 items-end justify-end gap-2">
                {i && <button className="btn-secondary btn-sm" disabled={busy} onClick={async () => { const r = await run(() => post(`/integrations/${p.key}/test`)); toast(r.ok ? `${p.name} test worked` : `${p.name} test failed. Check the details.`, r.ok ? 'success' : 'error'); load() }}><Zap className="h-3.5 w-3.5" />Test</button>}
                {i && admin && <button className="btn-ghost btn-sm text-red-600" onClick={() => setConfirm(p)}><Trash2 className="h-3.5 w-3.5" /></button>}
                {!p.soon && admin && <button className="btn-primary btn-sm" onClick={() => setEdit({ p, config: { events: i?.summary?.events || [] }, enabled: i ? i.enabled : true })}>{i ? 'Edit' : 'Connect'}</button>}
              </div>
            </div>
          )
        })}
        <div className="card flex flex-col p-5">
          <div className="flex items-start gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-700"><KeyRound className="h-5 w-5" /></div>
            <div className="flex-1"><div className="font-bold">REST API</div><p className="mt-1 text-sm text-slate-500">Everything in Peers Leads is available through the API: contacts, campaigns, inbox and stats. Create a personal token to use it from scripts or AI tools.</p></div>
          </div>
          <div className="mt-4 flex flex-1 items-end justify-end"><Link to="/settings/api" className="btn-secondary btn-sm">Manage API tokens</Link></div>
        </div>
      </div>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit ? `Connect ${edit.p.name}` : ''} footer={<button className="btn-primary" disabled={busy} onClick={async () => { await run(() => post('/integrations', { provider: edit.p.key, config: edit.config, enabled: edit.enabled }), 'Saved'); setEdit(null); load() }}>Save</button>}>
        {edit && <div className="space-y-4">
          {edit.p.fields.map(([k, l, ph, hint]) => <Field key={k} label={l} hint={`${hint}${byKey[edit.p.key] ? ' Leave empty to keep the saved value.' : ''}`}><input className="input" type={k === 'token' ? 'password' : 'text'} autoComplete="off" placeholder={ph} value={edit.config[k] || ''} onChange={(e) => setEdit({ ...edit, config: { ...edit.config, [k]: e.target.value } })} /></Field>)}
          {edit.p.events && <Field label="Send these events" hint="Leave all unticked to send every event."><div className="flex flex-wrap gap-4">{EVENTS.map(([k, l]) => <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={(edit.config.events || []).includes(k)} onChange={() => { const ev = edit.config.events || []; setEdit({ ...edit, config: { ...edit.config, events: ev.includes(k) ? ev.filter((x) => x !== k) : [...ev, k] } }) }} />{l}</label>)}</div></Field>}
          <Toggle checked={edit.enabled} onChange={(v) => setEdit({ ...edit, enabled: v })} label="Enabled" />
        </div>}
      </Modal>
      <Confirm open={!!confirm} danger title={`Disconnect ${confirm?.name}?`} text="The saved details are deleted." confirmLabel="Disconnect" busy={busy} onClose={() => setConfirm(null)} onConfirm={async () => { await run(() => del(`/integrations/${confirm.key}`), 'Disconnected'); setConfirm(null); load() }} />
    </div>
  )
}
