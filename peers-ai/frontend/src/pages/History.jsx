import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { History as HistoryIcon, MessagesSquare, Search, Trash2, RefreshCw, Download, Copy, Wrench } from 'lucide-react'
import { del, get, post, qs, fmtDateTime, fmtDuration } from '../lib/api'
import { Badge, Drawer, Empty, Loading, PageHeader, Pagination, Spinner, useAction, useLoad, useToast } from '../components/ui'

const sentimentColor = { positive: 'green', neutral: 'gray', negative: 'red' }
const LEAD = { interested: ['Interested', 'green'], call_back: ['Call back later', 'amber'], not_interested: ['Not interested', 'red'], do_not_call: ['Do not call', 'red'], wrong_number: ['Wrong number', 'gray'], unclear: ['Not clear', 'gray'] }
const reasonLabel = { user_hangup: 'Caller hung up', end_call: 'Agent ended', transfer_call: 'Transferred', agent_transfer: 'Handed to agent', voicemail: 'Voicemail', no_answer: 'No answer', busy: 'Busy', dial_failed: 'Could not dial', max_duration: 'Time limit', silence: 'Silence' }

export default function History({ kind }) {
  const chat = kind === 'chat'
  const [sp, setSp] = useSearchParams()
  const [f, setF] = useState({ search: '', agent_id: '', successful: '', lead: '', sentiment: '', channel: '', from: '', to: '', page: 1 })
  const { data: agentsData } = useLoad(() => get('/agents'), [])
  const { data, loading, reload } = useLoad(() => get('/calls' + qs({ kind: chat ? 'chat' : 'call', ...f })), [kind, JSON.stringify(f)])
  const [open, setOpen] = useState(null)
  const set = (k, v) => setF({ ...f, [k]: v, page: 1 })

  useEffect(() => { const uid = sp.get('open'); if (uid) { get(`/calls/${uid}`).then(setOpen).catch(() => {}); sp.delete('open'); setSp(sp, { replace: true }) } }, [])

  return (
    <div>
      <PageHeader icon={chat ? MessagesSquare : HistoryIcon} title={chat ? 'Chat history' : 'Call history'} subtitle={chat ? 'Every chat with your agents, with AI notes.' : 'Every call with transcript, AI summary and the details collected.'} actions={<button className="btn-secondary" onClick={() => reload()}><RefreshCw className="h-4 w-4" />Refresh</button>} />
      <div className="card">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3 dark:border-ink-800">
          <div className="relative w-56"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input className="input pl-9" placeholder={chat ? 'Chat ID' : 'Call ID or number'} value={f.search} onChange={(e) => set('search', e.target.value)} /></div>
          <select className="input w-44" value={f.agent_id} onChange={(e) => set('agent_id', e.target.value)}><option value="">All agents</option>{(agentsData?.agents || []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          {!chat && <select className="input w-36" value={f.channel} onChange={(e) => set('channel', e.target.value)}><option value="">Web and phone</option><option value="web_call">Web calls</option><option value="phone_call">Phone calls</option></select>}
          <select className="input w-36" value={f.successful} onChange={(e) => set('successful', e.target.value)}><option value="">Any outcome</option><option value="yes">Successful</option><option value="no">Not successful</option></select>
          <select className="input w-36" value={f.lead} onChange={(e) => set('lead', e.target.value)}><option value="">Any lead status</option>{Object.entries(LEAD).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
          <select className="input w-32" value={f.sentiment} onChange={(e) => set('sentiment', e.target.value)}><option value="">Any mood</option><option value="positive">Positive</option><option value="neutral">Neutral</option><option value="negative">Negative</option></select>
          <input type="date" className="input w-36" value={f.from} onChange={(e) => set('from', e.target.value)} title="From" />
          <input type="date" className="input w-36" value={f.to} onChange={(e) => set('to', e.target.value)} title="To" />
        </div>
        {loading ? <Loading /> : !data?.data?.length ? <Empty icon={chat ? MessagesSquare : HistoryIcon} title={chat ? 'No chats yet' : 'No calls yet'} text="Test an agent from its page and the conversation shows up here." /> : (
          <>
            <table className="table">
              <thead><tr><th>Time</th><th>Agent</th>{!chat && <th>Type</th>}<th>{chat ? 'Messages' : 'Duration'}</th><th>Ended by</th><th>Outcome</th><th>Lead</th><th>Mood</th>{!chat && <th>Speed</th>}</tr></thead>
              <tbody>{data.data.map((c) => (
                <tr key={c.id} className="cursor-pointer" onClick={() => get(`/calls/${c.uid}`).then(setOpen)}>
                  <td className="text-xs">{fmtDateTime(c.created_at)}{c.is_test && <Badge className="ml-1">Test</Badge>}</td>
                  <td className="text-sm font-medium">{c.agent?.name || '—'}</td>
                  {!chat && <td className="text-xs">{c.channel === 'web_call' ? 'Web call' : c.direction === 'outbound' ? `Call to ${c.to_number}` : `Call from ${c.from_number}`}</td>}
                  <td className="text-xs tabular-nums">{chat ? (c.transcript || []).filter((m) => m.role !== 'action').length : fmtDuration(c.duration_ms)}</td>
                  <td className="text-xs">{c.status === 'ongoing' ? <Badge color="teal">Live</Badge> : reasonLabel[c.end_reason] || c.end_reason || '—'}</td>
                  <td>{c.analysis?.successful === true ? <Badge color="green">Successful</Badge> : c.analysis?.successful === false ? <Badge color="red">Not successful</Badge> : <span className="text-xs text-slate-400">—</span>}</td>
                  <td>{LEAD[c.analysis?.custom?.lead_status] ? <Badge color={LEAD[c.analysis.custom.lead_status][1]}>{LEAD[c.analysis.custom.lead_status][0]}</Badge> : <span className="text-xs text-slate-400">—</span>}</td>
                  <td>{c.analysis?.sentiment ? <Badge color={sentimentColor[c.analysis.sentiment]}>{c.analysis.sentiment}</Badge> : '—'}</td>
                  {!chat && <td className="text-xs tabular-nums">{c.latency_ms ? `${(c.latency_ms / 1000).toFixed(1)}s` : '—'}</td>}
                </tr>
              ))}</tbody>
            </table>
            <Pagination meta={data} onPage={(p) => setF({ ...f, page: p })} />
          </>
        )}
      </div>
      <CallDrawer call={open} onClose={() => setOpen(null)} onChanged={(c) => { setOpen(c); reload(true) }} onDeleted={() => { setOpen(null); reload() }} />
    </div>
  )
}

export function CallDrawer({ call, onClose, onChanged, onDeleted }) {
  const [run, busy] = useAction()
  const toast = useToast()
  if (!call) return null
  const a = call.analysis || {}
  const fields = (call.agent?.post_call || []).filter((f) => !f.builtin)
  const exportTxt = () => {
    const t = (call.transcript || []).map((m) => `${m.role === 'agent' ? 'Agent' : m.role === 'user' ? 'Caller' : '*'}: ${m.text}`).join('\n')
    const el = document.createElement('a'); el.href = URL.createObjectURL(new Blob([t], { type: 'text/plain' })); el.download = `${call.uid}.txt`; el.click()
  }
  return (
    <Drawer open onClose={onClose} title={call.channel === 'chat' ? 'Chat details' : 'Call details'} width="max-w-2xl">
      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-slate-500">
        <span className="flex items-center gap-1 font-mono">{call.uid}<button title="Copy" onClick={() => { navigator.clipboard.writeText(call.uid); toast('Copied') }}><Copy className="h-3 w-3" /></button></span>
        <span>· {fmtDateTime(call.created_at)}</span>
        {call.channel !== 'chat' && <span>· {fmtDuration(call.duration_ms)}</span>}
        <span>· {call.agent?.name}{call.agent_version ? ` v${call.agent_version}` : ''}</span>
        {call.is_test && <Badge>Test</Badge>}
      </div>
      {call.recording_path && <audio controls className="mb-4 w-full" src={call.recording_path} />}
      <div className="card mb-4 p-4">
        <div className="mb-2 flex items-center justify-between"><div className="font-semibold">AI notes</div>
          <button className="btn-ghost btn-sm" disabled={busy} onClick={() => run(() => post(`/calls/${call.uid}/analyze`), 'Analysed again').then(onChanged)}>{busy ? <Spinner /> : <RefreshCw className="h-3.5 w-3.5" />}Analyse again</button></div>
        <p className="text-sm text-slate-700 dark:text-slate-300">{a.summary || <span className="text-slate-400">No summary yet.</span>}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {a.successful !== undefined && a.successful !== null && <Badge color={a.successful ? 'green' : 'red'}>{a.successful ? 'Successful' : 'Not successful'}</Badge>}
          {a.sentiment && <Badge color={sentimentColor[a.sentiment]}>Mood: {a.sentiment}</Badge>}
          {call.end_reason && <Badge>{reasonLabel[call.end_reason] || call.end_reason}</Badge>}
          {call.latency_ms && <Badge color="blue">Avg reply {(call.latency_ms / 1000).toFixed(1)}s</Badge>}
          {call.qa?.score != null && <Badge color="violet">Quality {call.qa.score}/100</Badge>}
        </div>
        {(fields.length > 0 || Object.keys(a.custom || {}).length > 0) && (
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
            {[...new Set([...fields.map((f) => f.key), ...Object.keys(a.custom || {})])].map((k) => <div key={k}><dt className="text-xs text-slate-400">{k}</dt><dd>{a.custom?.[k] === undefined || a.custom?.[k] === null ? '—' : String(a.custom[k])}</dd></div>)}
          </dl>
        )}
        {call.qa?.issues?.length > 0 && <div className="mt-3 text-xs"><div className="font-semibold text-amber-700">Could be better</div><ul className="ml-4 list-disc text-slate-600">{call.qa.issues.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
      </div>
      {call.contact && <div className="card mb-4 p-4 text-sm"><div className="mb-1 font-semibold">Contact</div>{[call.contact.first_name, call.contact.last_name].filter(Boolean).join(' ')} · {call.contact.phone}{call.contact.memory && <p className="mt-1 text-xs text-slate-500">Memory: {call.contact.memory}</p>}</div>}
      {Object.keys(call.variables || {}).length > 0 && <div className="card mb-4 p-4 text-xs"><div className="mb-1 text-sm font-semibold">Variables passed in</div>{Object.entries(call.variables).map(([k, v]) => <div key={k}><span className="text-slate-400">{k}:</span> {String(v)}</div>)}</div>}
      <div className="card p-4">
        <div className="mb-3 flex items-center justify-between"><div className="font-semibold">Transcript</div><button className="btn-ghost btn-sm" onClick={exportTxt}><Download className="h-3.5 w-3.5" />Download</button></div>
        <div className="space-y-2">
          {(call.transcript || []).map((m, i) => m.role === 'action' ? <div key={i} className="flex items-center justify-center gap-1 text-xs text-violet-600"><Wrench className="h-3 w-3" />{m.text}</div> : (
            <div key={i} className={m.role === 'user' ? 'text-right' : ''}>
              <div className="text-[10px] uppercase tracking-wide text-slate-400">{m.role === 'agent' ? 'Agent' : 'Caller'}{m.t !== undefined && call.channel !== 'chat' ? ` · ${fmtDuration(m.t)}` : ''}</div>
              <div className={`inline-block max-w-[85%] rounded-2xl px-3 py-2 text-left text-sm ${m.role === 'user' ? 'bg-brand-700 text-white' : 'bg-slate-100 dark:bg-ink-800'}`}>{m.text}</div>
            </div>
          ))}
        </div>
      </div>
      <button className="btn-ghost btn-sm mt-4 text-rose-600" onClick={() => run(() => del(`/calls/${call.uid}`), 'Deleted').then(onDeleted)}><Trash2 className="h-3.5 w-3.5" />Delete</button>
    </Drawer>
  )
}
