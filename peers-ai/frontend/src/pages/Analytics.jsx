import { useState } from 'react'
import { BarChart3, PhoneCall, Clock, Zap, CheckCircle2, IndianRupee } from 'lucide-react'
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, BarChart, Bar, PieChart, Pie, Cell } from 'recharts'
import { get, qs, fmtDuration } from '../lib/api'
import { Loading, PageHeader, Segmented, Stat, useLoad } from '../components/ui'

const COLORS = ['#0d9479', '#38bdf8', '#f59e0b', '#f43f5e', '#8b5cf6', '#94a3b8']
const short = (d) => new Date(d + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

function ChartCard({ title, children }) {
  return <div className="card p-4"><div className="mb-3 text-sm font-semibold">{title}</div><div className="h-56">{children}</div></div>
}
function Trend({ data, k, unit = '' }) {
  return (
    <ResponsiveContainer><LineChart data={data}><CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" /><XAxis dataKey="day" tickFormatter={short} fontSize={11} /><YAxis fontSize={11} width={36} /><Tooltip labelFormatter={short} formatter={(v) => `${v}${unit}`} /><Line type="monotone" dataKey={k} stroke="#0d9479" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer>
  )
}
function Donut({ data }) {
  const rows = Object.entries(data || {}).map(([name, value]) => ({ name: name.replace(/_/g, ' '), value }))
  if (!rows.length) return <div className="grid h-full place-items-center text-xs text-slate-400">No data yet</div>
  return (
    <ResponsiveContainer><PieChart><Pie data={rows} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={2}>{rows.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer>
  )
}

export default function Analytics() {
  const [kind, setKind] = useState('call')
  const [range, setRange] = useState({ from: '', to: '', agent_id: '' })
  const { data: agentsData } = useLoad(() => get('/agents'), [])
  const { data, loading } = useLoad(() => get('/analytics' + qs({ kind, ...range })), [kind, JSON.stringify(range)])
  return (
    <div>
      <PageHeader icon={BarChart3} title="Analytics" subtitle="How your agents are doing. Days are in India time." actions={<>
        <Segmented value={kind} onChange={setKind} options={[{ value: 'call', label: 'Calls' }, { value: 'chat', label: 'Chats' }]} />
        <select className="input w-44" value={range.agent_id} onChange={(e) => setRange({ ...range, agent_id: e.target.value })}><option value="">All agents</option>{(agentsData?.agents || []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        <input type="date" className="input w-36" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} />
        <input type="date" className="input w-36" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />
      </>} />
      {loading || !data ? <Loading /> : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Stat icon={PhoneCall} label={kind === 'chat' ? 'Chats' : 'Calls'} value={data.total} />
            <Stat icon={CheckCircle2} label="Successful" value={data.successful?.successful || 0} color="text-emerald-700 bg-emerald-50" />
            <Stat icon={Clock} label="Average length" value={fmtDuration(data.avg_duration_ms)} color="text-sky-700 bg-sky-50" />
            <Stat icon={Zap} label="Average reply time" value={data.avg_latency_ms ? `${(data.avg_latency_ms / 1000).toFixed(1)}s` : '—'} color="text-amber-700 bg-amber-50" />
            <Stat icon={IndianRupee} label="Provider cost" value={data.cost ? data.cost.toFixed(2) : '0'} color="text-violet-700 bg-violet-50" />
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ChartCard title={kind === 'chat' ? 'Chats per day' : 'Calls per day'}><ResponsiveContainer><BarChart data={data.series}><CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" /><XAxis dataKey="day" tickFormatter={short} fontSize={11} /><YAxis fontSize={11} width={30} allowDecimals={false} /><Tooltip labelFormatter={short} /><Bar dataKey="calls" fill="#0d9479" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></ChartCard>
            <ChartCard title="Success rate"><Trend data={data.series} k="success_rate" unit="%" /></ChartCard>
            {kind !== 'chat' && <ChartCard title="Average call length (seconds)"><Trend data={data.series} k="avg_duration_s" unit="s" /></ChartCard>}
            {kind !== 'chat' && <ChartCard title="Average reply time (ms)"><Trend data={data.series} k="avg_latency" unit=" ms" /></ChartCard>}
            {kind !== 'chat' && <ChartCard title="Answered rate"><Trend data={data.series} k="pickup_rate" unit="%" /></ChartCard>}
            {kind !== 'chat' && <ChartCard title="Transfer rate"><Trend data={data.series} k="transfer_rate" unit="%" /></ChartCard>}
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
            <ChartCard title="Outcome"><Donut data={data.successful} /></ChartCard>
            <ChartCard title="Caller mood"><Donut data={data.sentiment} /></ChartCard>
            <ChartCard title="How it ended"><Donut data={data.end_reason} /></ChartCard>
            <ChartCard title="Type"><Donut data={data.direction} /></ChartCard>
          </div>
        </div>
      )}
    </div>
  )
}
