import { useState } from 'react'
import { ClipboardCheck, Gauge, CheckCircle2, ListChecks } from 'lucide-react'
import { get, fmtDateTime, fmtDuration } from '../lib/api'
import { Badge, Empty, Loading, PageHeader, Stat, useLoad } from '../components/ui'
import { CallDrawer } from './History'

export default function Quality() {
  const { data, loading } = useLoad(() => get('/qa'), [])
  const [open, setOpen] = useState(null)
  if (loading || !data) return <Loading />
  return (
    <div>
      <PageHeader icon={ClipboardCheck} title="Call quality" subtitle="AI reviews every finished call: a score, whether the issue was solved, and what the agent could do better." />
      <div className="mb-4 grid grid-cols-1 gap-3 md:grid-cols-3">
        <Stat icon={Gauge} label="Average quality score" value={data.average_score ?? '—'} sub="/ 100" />
        <Stat icon={CheckCircle2} label="Reached the goal" value={data.resolution_rate != null ? `${data.resolution_rate}%` : '—'} color="text-emerald-700 bg-emerald-50" />
        <Stat icon={ListChecks} label="Calls reviewed" value={`${data.analysed} of ${data.total}`} color="text-sky-700 bg-sky-50" />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="card p-4">
          <div className="mb-2 font-semibold">Most common issues</div>
          {!Object.keys(data.issues || {}).length ? <p className="text-sm text-slate-500">No issues found yet.</p> : Object.entries(data.issues).map(([k, n]) => <div key={k} className="flex justify-between gap-2 border-b border-slate-100 py-1.5 text-sm last:border-0 dark:border-ink-800"><span>{k}</span><Badge>{n}</Badge></div>)}
        </div>
        <div className="card lg:col-span-2">
          {!data.calls.length ? <Empty icon={ClipboardCheck} title="Nothing reviewed yet" text="Finished calls are reviewed automatically." /> : (
            <table className="table">
              <thead><tr><th>Time</th><th>Agent</th><th>Length</th><th>Score</th><th>Goal</th></tr></thead>
              <tbody>{data.calls.map((c) => (
                <tr key={c.id} className="cursor-pointer" onClick={() => get(`/calls/${c.uid}`).then(setOpen)}>
                  <td className="text-xs">{fmtDateTime(c.created_at)}</td>
                  <td>{c.agent?.name}</td>
                  <td className="text-xs">{fmtDuration(c.duration_ms)}</td>
                  <td><Badge color={c.qa?.score >= 80 ? 'green' : c.qa?.score >= 50 ? 'amber' : 'red'}>{c.qa?.score ?? '—'}</Badge></td>
                  <td>{c.analysis?.successful ? <Badge color="green">Yes</Badge> : <Badge color="red">No</Badge>}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </div>
      </div>
      <CallDrawer call={open} onClose={() => setOpen(null)} onChanged={setOpen} onDeleted={() => setOpen(null)} />
    </div>
  )
}
