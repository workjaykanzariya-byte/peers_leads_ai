import { useEffect, useState } from 'react'
import { Activity, Radio } from 'lucide-react'
import { get, fmtDuration } from '../lib/api'
import { Badge, Empty, PageHeader } from '../components/ui'
import { CallDrawer } from './History'

export default function Live() {
  const [calls, setCalls] = useState([])
  const [open, setOpen] = useState(null)
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const load = () => get('/calls/live').then(setCalls).catch(() => {})
    load()
    const t = setInterval(() => { load(); setNow(Date.now()) }, 3000)
    return () => clearInterval(t)
  }, [])
  useEffect(() => { if (open) { const t = setInterval(() => get(`/calls/${open.uid}`).then(setOpen).catch(() => {}), 3000); return () => clearInterval(t) } }, [open?.uid])
  return (
    <div>
      <PageHeader icon={Activity} title="Live calls" subtitle="Conversations happening right now. Updates every few seconds." actions={<Badge color="teal"><Radio className="h-3 w-3" />{calls.length} live</Badge>} />
      <div className="card">
        {!calls.length ? <Empty icon={Activity} title="No live calls" text="Calls and chats appear here while they are going on." /> : (
          <table className="table">
            <thead><tr><th>Agent</th><th>Type</th><th>With</th><th>Running for</th><th>Last said</th></tr></thead>
            <tbody>{calls.map((c) => { const last = (c.transcript || []).filter((m) => m.role !== 'action').slice(-1)[0]; return (
              <tr key={c.id} className="cursor-pointer" onClick={() => get(`/calls/${c.uid}`).then(setOpen)}>
                <td className="font-medium"><span className="mr-2 inline-block h-2 w-2 animate-pulse rounded-full bg-rose-500" />{c.agent?.name}</td>
                <td className="text-xs">{c.channel === 'chat' ? 'Chat' : c.channel === 'web_call' ? 'Web call' : 'Phone call'}</td>
                <td className="text-xs">{c.to_number || c.from_number || (c.is_test ? 'Test' : '—')}</td>
                <td className="text-xs tabular-nums">{fmtDuration(now - new Date(c.started_at || c.created_at).getTime())}</td>
                <td className="max-w-md truncate text-xs text-slate-500">{last ? `${last.role === 'agent' ? 'Agent' : 'Caller'}: ${last.text}` : '—'}</td>
              </tr>) })}</tbody>
          </table>
        )}
      </div>
      <CallDrawer call={open} onClose={() => setOpen(null)} onChanged={setOpen} onDeleted={() => setOpen(null)} />
    </div>
  )
}
