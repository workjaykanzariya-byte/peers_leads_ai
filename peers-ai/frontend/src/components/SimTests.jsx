import { useState } from 'react'
import { FlaskConical, Play, Plus, Pencil, Trash2, CheckCircle2, XCircle, ChevronDown } from 'lucide-react'
import { del, post } from '../lib/api'
import { Field, Modal, Spinner, cx, useToast } from './ui'

const EXAMPLE = {
  name: 'Asks about price',
  persona: 'Rahul, a business owner from Ahmedabad. He wants to know the membership price and when the meetings happen. He is a bit rushed.',
  goal: 'The agent gives the correct price and meeting day from the knowledge base, and asks for his name and company.',
  turns: 4,
}

/** Simulation tests: an AI caller plays a persona against the agent, then a judge checks the goal. */
export default function SimTests({ agent, beforeStart }) {
  const [tests, setTests] = useState(agent.settings?.tests || [])
  const [edit, setEdit] = useState(null)
  const [running, setRunning] = useState({})
  const [open, setOpen] = useState(null)
  const toast = useToast()

  const save = async () => {
    try {
      const t = await post(`/agents/${agent.id}/tests`, edit)
      setTests((all) => [...all.filter((x) => x.id !== t.id), t])
      setEdit(null)
    } catch (e) { toast(e.message, 'error') }
  }
  const remove = async (t) => { await del(`/agents/${agent.id}/tests/${t.id}`); setTests((all) => all.filter((x) => x.id !== t.id)) }
  const run = async (t) => {
    await beforeStart?.()
    setRunning((r) => ({ ...r, [t.id]: true }))
    try {
      const last = await post(`/agents/${agent.id}/tests/${t.id}/run`)
      setTests((all) => all.map((x) => (x.id === t.id ? { ...x, last } : x)))
      setOpen(t.id)
    } catch (e) { toast(e.message, 'error') } finally { setRunning((r) => ({ ...r, [t.id]: false })) }
  }
  const runAll = async () => { for (const t of tests) await run(t) }
  const passed = tests.filter((t) => t.last?.passed).length

  return (
    <div className="flex h-full flex-col">
      <div className="mb-2 flex items-center justify-between">
        <div className="text-xs text-slate-500">{tests.length ? `${passed} of ${tests.filter((t) => t.last).length} passed last run` : 'An AI caller talks to your agent and checks the result.'}</div>
        <div className="flex gap-1">
          {tests.length > 1 && <button className="btn-secondary btn-sm" onClick={runAll} disabled={Object.values(running).some(Boolean)}><Play className="h-3.5 w-3.5" />Run all</button>}
          <button className="btn-secondary btn-sm" onClick={() => setEdit(tests.length ? { name: '', persona: '', goal: '', turns: 4 } : EXAMPLE)}><Plus className="h-3.5 w-3.5" />New test</button>
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto scroll-thin">
        {!tests.length && (
          <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500 dark:border-ink-800">
            <FlaskConical className="mx-auto mb-2 h-6 w-6 text-brand-600" />
            Write who the caller is and what a good result looks like. Run it after every prompt change to catch mistakes before real calls.
          </div>
        )}
        {tests.map((t) => (
          <div key={t.id} className="rounded-xl border border-slate-200 dark:border-ink-800">
            <div className="flex items-center gap-2 p-2.5">
              {running[t.id] ? <Spinner className="h-4 w-4" /> : t.last ? (t.last.passed ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <XCircle className="h-4 w-4 text-rose-600" />) : <FlaskConical className="h-4 w-4 text-slate-400" />}
              <button className="min-w-0 flex-1 truncate text-left text-sm font-semibold" onClick={() => setOpen(open === t.id ? null : t.id)}>{t.name}</button>
              {t.last?.score != null && <span className="text-xs tabular-nums text-slate-500">{t.last.score}</span>}
              <button className="btn-ghost btn-sm" title="Run" disabled={running[t.id]} onClick={() => run(t)}><Play className="h-3.5 w-3.5" /></button>
              <button className="btn-ghost btn-sm" title="Edit" onClick={() => setEdit(t)}><Pencil className="h-3.5 w-3.5" /></button>
              <button className="btn-ghost btn-sm" title="Delete" onClick={() => remove(t)}><Trash2 className="h-3.5 w-3.5" /></button>
              <ChevronDown className={cx('h-4 w-4 text-slate-400 transition', open === t.id && 'rotate-180')} />
            </div>
            {running[t.id] && <div className="px-3 pb-2 text-xs text-slate-500">Running the conversation… this takes a minute or two on your own AI.</div>}
            {open === t.id && t.last && (
              <div className="space-y-2 border-t border-slate-100 p-3 text-xs dark:border-ink-800">
                <div className={cx('rounded-lg p-2', t.last.passed ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800')}>{t.last.reason}</div>
                {t.last.checks?.length > 0 && <ul className="space-y-0.5">{t.last.checks.map((c, i) => <li key={i} className="flex items-center gap-1.5">{c.met ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <XCircle className="h-3.5 w-3.5 text-rose-600" />}{c.part}</li>)}</ul>}
                <div className="space-y-1.5">
                  {t.last.transcript.map((m, i) => (
                    <div key={i} className={cx('rounded-lg px-2 py-1.5', m.role === 'agent' ? 'bg-slate-100 dark:bg-ink-800' : m.role === 'user' ? 'ml-6 bg-brand-50 dark:bg-brand-900/30' : 'text-center italic text-slate-400')}>
                      <span className="font-semibold">{m.role === 'agent' ? 'Agent' : m.role === 'user' ? 'Test caller' : 'Action'}: </span>{m.text}
                    </div>
                  ))}
                </div>
                <div className="text-slate-400">{t.last.avg_latency_ms ? `Average reply ${(t.last.avg_latency_ms / 1000).toFixed(1)}s · ` : ''}{new Date(t.last.ran_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</div>
              </div>
            )}
          </div>
        ))}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit test' : 'New simulation test'} footer={<button className="btn-primary" disabled={!edit?.name || !edit?.persona || !edit?.goal} onClick={save}>Save test</button>}>
        {edit && (
          <div className="space-y-3">
            <Field label="Name"><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="Who is calling" hint="Their name, situation, what they want, and how they behave."><textarea className="input min-h-[90px]" value={edit.persona} onChange={(e) => setEdit({ ...edit, persona: e.target.value })} /></Field>
            <Field label="What a good result looks like" hint="The judge checks each part of this."><textarea className="input min-h-[70px]" value={edit.goal} onChange={(e) => setEdit({ ...edit, goal: e.target.value })} /></Field>
            <Field label="Caller turns"><input className="input w-24" type="number" min={1} max={10} value={edit.turns} onChange={(e) => setEdit({ ...edit, turns: Number(e.target.value) })} /></Field>
          </div>
        )}
      </Modal>
    </div>
  )
}
