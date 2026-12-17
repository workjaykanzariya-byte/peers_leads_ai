import { useEffect, useState } from 'react'
import { Check, GitBranch, Plus, Sparkles, X } from 'lucide-react'
import { post } from '../lib/api'
import { Badge, Field, Menu, MenuItem, Modal, Spinner, useAction } from './ui'

export function ImproveModal({ open, agent, onClose, onApply }) {
  const [ask, setAsk] = useState('')
  const [out, setOut] = useState(null)
  const [run, busy] = useAction()
  useEffect(() => { if (open) { setAsk(''); setOut(null) } }, [open])
  return (
    <Modal open={open} onClose={onClose} size="lg" title="Edit instructions with AI" subtitle="Say what to change. You see the new version before it is used."
      footer={out ? <><button className="btn-secondary" onClick={() => setOut(null)}>Back</button><button className="btn-primary" onClick={() => { onApply(out); onClose() }}><Check className="h-4 w-4" />Use this</button></>
        : <><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || ask.trim().length < 4} onClick={() => run(() => post(`/agents/${agent.id}/improve`, { instruction: ask })).then((r) => setOut(r.prompt))}>{busy ? <Spinner /> : <Sparkles className="h-4 w-4" />}{busy ? 'Writing…' : 'Rewrite'}</button></>}>
      {out ? <textarea className="input font-mono text-xs" rows={18} value={out} onChange={(e) => setOut(e.target.value)} /> : (
        <>
          <textarea className="input" rows={4} autoFocus value={ask} onChange={(e) => setAsk(e.target.value)} placeholder="For example: Ask for the caller's city first, and offer a callback if they are busy." />
          <div className="mt-2 flex flex-wrap gap-1.5">{['Make it shorter and clearer', 'Add handling for price questions', 'Make the tone warmer', 'Add steps to book a meeting'].map((s) => <button key={s} className="rounded-full border border-slate-200 px-2.5 py-1 text-xs hover:bg-slate-50 dark:border-ink-800 dark:hover:bg-ink-800" onClick={() => setAsk(s)}>{s}</button>)}</div>
        </>
      )}
    </Modal>
  )
}

export function FunctionModal({ state, catalog, agents, onClose, onSave }) {
  const [f, setF] = useState(null)
  useEffect(() => { setF(state ? { ...state.f } : null) }, [state])
  if (!f) return null
  const t = catalog.functions.find((x) => x.type === f.type)
  const u = (k, v) => setF({ ...f, [k]: v })
  return (
    <Modal open onClose={onClose} title={t?.title} subtitle={t?.about} footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!f.name} onClick={() => onSave(f)}>Save</button></>}>
      <div className="space-y-3">
        <Field label="Name"><input className="input" value={f.name} onChange={(e) => u('name', e.target.value.replace(/\s+/g, '_'))} /></Field>
        <Field label="When to use it" hint="Tell the agent in plain words."><textarea className="input" rows={2} value={f.description || ''} onChange={(e) => u('description', e.target.value)} placeholder="When the caller asks to speak to a person" /></Field>
        {f.type === 'transfer_call' && <Field label="Transfer to number"><input className="input" value={f.number || ''} onChange={(e) => u('number', e.target.value)} placeholder="+91 98xxxxxxxx" /></Field>}
        {f.type === 'agent_transfer' && <Field label="Hand over to"><select className="input" value={f.agent_id || ''} onChange={(e) => u('agent_id', Number(e.target.value))}><option value="">Choose agent</option>{agents.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>}
        {f.type === 'send_sms' && <Field label="Message to send (optional)" hint="Leave empty to let the agent write it."><textarea className="input" rows={2} value={f.message || ''} onChange={(e) => u('message', e.target.value)} /></Field>}
        {f.type === 'extract_variable' && <Field label="Variable name"><input className="input" value={f.variable || ''} onChange={(e) => u('variable', e.target.value.replace(/\W+/g, '_'))} placeholder="email" /></Field>}
        {f.type === 'book_meeting' && <Field label="Booking link (optional)"><input className="input" value={f.link || ''} onChange={(e) => u('link', e.target.value)} placeholder="https://calendly.com/…" /></Field>}
        {f.type === 'custom' && <>
          <div className="grid grid-cols-4 gap-2"><Field label="Method"><select className="input" value={f.method || 'POST'} onChange={(e) => u('method', e.target.value)}><option>POST</option><option>GET</option></select></Field><Field label="URL" className="col-span-3"><input className="input" value={f.url || ''} onChange={(e) => u('url', e.target.value)} placeholder="https://…" /></Field></div>
          <Field label="Details the agent sends (JSON)" hint='For example {"city": "string", "date": "string"}'><textarea className="input font-mono text-xs" rows={4} defaultValue={typeof f.parameters === 'string' ? f.parameters : JSON.stringify(f.parameters || {}, null, 2)} onBlur={(e) => { try { u('parameters', JSON.parse(e.target.value)) } catch { u('parameters', e.target.value) } }} /></Field>
          <Field label="Timeout (s)"><input type="number" className="input" value={f.timeout || 10} onChange={(e) => u('timeout', Number(e.target.value))} /></Field>
        </>}
      </div>
    </Modal>
  )
}

export function FieldModal({ state, onClose, onSave }) {
  const [f, setF] = useState(null)
  useEffect(() => { setF(state ? { ...state.f } : null) }, [state])
  if (!f) return null
  return (
    <Modal open onClose={onClose} title="Field to record after each call" size="sm" footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!f.key} onClick={() => onSave(f)}>Save</button></>}>
      <div className="space-y-3">
        <Field label="Name"><input className="input" value={f.key} onChange={(e) => setF({ ...f, key: e.target.value.toLowerCase().replace(/\W+/g, '_') })} placeholder="budget" /></Field>
        <Field label="Type"><select className="input" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}><option value="text">Text</option><option value="boolean">Yes / no</option><option value="number">Number</option><option value="enum">Pick one of a list</option></select></Field>
        {f.type === 'enum' && <Field label="Choices (comma separated)"><input className="input" defaultValue={(f.options || []).join(', ')} onBlur={(e) => setF({ ...f, options: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} placeholder="hot, warm, cold" /></Field>}
        <Field label="What to record"><input className="input" value={f.about || ''} onChange={(e) => setF({ ...f, about: e.target.value })} placeholder="Monthly budget the caller mentioned" /></Field>
      </div>
    </Modal>
  )
}

/** Conversation flow: steps the agent goes through, each with its own instruction and where to go next. */
export function FlowEditor({ flow, onChange }) {
  const nodes = flow.nodes || []
  const set = (i, patch) => onChange({ ...flow, nodes: nodes.map((n, j) => (j === i ? { ...n, ...patch } : n)) })
  const add = (type) => onChange({ ...flow, nodes: [...nodes, { id: `n${Date.now()}`, type, title: type === 'end' ? 'End call' : type === 'transfer' ? 'Transfer' : 'New step', instruction: '', edges: [] }] })
  return (
    <div className="card mb-4">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5 dark:border-ink-800">
        <div className="flex items-center gap-2 text-sm font-semibold"><GitBranch className="h-4 w-4" />Conversation steps</div>
        <Menu trigger={<button className="btn-secondary btn-sm"><Plus className="h-3.5 w-3.5" />Add step</button>}>
          <MenuItem onClick={() => add('conversation')}>Conversation</MenuItem><MenuItem onClick={() => add('transfer')}>Transfer call</MenuItem><MenuItem onClick={() => add('end')}>End call</MenuItem>
        </Menu>
      </div>
      <div className="space-y-3 p-4">
        {!nodes.length && <p className="text-sm text-slate-500">Add the first step, for example a greeting.</p>}
        {nodes.map((n, i) => (
          <div key={n.id} className="rounded-xl border border-slate-200 p-3 dark:border-ink-800">
            <div className="mb-2 flex items-center gap-2">
              <span className="grid h-6 w-6 place-items-center rounded-full bg-brand-100 text-xs font-bold text-brand-800">{i + 1}</span>
              <input className="input h-8 flex-1 py-1 font-semibold" value={n.title} onChange={(e) => set(i, { title: e.target.value })} />
              <Badge>{n.type}</Badge>
              <button className="btn-ghost btn-sm" title="Remove step" onClick={() => onChange({ ...flow, nodes: nodes.filter((_, j) => j !== i) })}><X className="h-3.5 w-3.5" /></button>
            </div>
            {n.type !== 'end' && <textarea className="input text-sm" rows={2} value={n.instruction} onChange={(e) => set(i, { instruction: e.target.value })} placeholder={n.type === 'transfer' ? 'Tell the caller you are connecting them…' : 'What the agent says or asks in this step'} />}
            {n.type === 'conversation' && (
              <div className="mt-2 space-y-1.5">
                {(n.edges || []).map((e, k) => (
                  <div key={k} className="flex items-center gap-2 text-xs">
                    <span className="text-slate-500">If</span>
                    <input className="input h-7 flex-1 py-0.5 text-xs" value={e.when} onChange={(ev) => set(i, { edges: n.edges.map((x, q) => (q === k ? { ...x, when: ev.target.value } : x)) })} placeholder="the caller is interested" />
                    <span className="text-slate-500">go to</span>
                    <select className="input h-7 w-36 py-0.5 text-xs" value={e.to} onChange={(ev) => set(i, { edges: n.edges.map((x, q) => (q === k ? { ...x, to: ev.target.value } : x)) })}>{nodes.filter((x) => x.id !== n.id).map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select>
                    <button title="Remove path" onClick={() => set(i, { edges: n.edges.filter((_, q) => q !== k) })}><X className="h-3.5 w-3.5 text-slate-400" /></button>
                  </div>
                ))}
                <button className="text-xs font-semibold text-brand-700" onClick={() => set(i, { edges: [...(n.edges || []), { when: '', to: nodes.find((x) => x.id !== n.id)?.id || '' }] })}>+ Add a path</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
