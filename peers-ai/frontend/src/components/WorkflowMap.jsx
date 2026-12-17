import { PhoneIncoming, PhoneOutgoing, Bot, BookOpen, Wrench, ClipboardList, Brain, Webhook, ArrowDown, MessageSquare } from 'lucide-react'
import { Modal, cx } from './ui'

const FN_LABEL = { end_call: 'End call', transfer_call: 'Transfer call', agent_transfer: 'Hand over to agent', press_digit: 'Press keypad digit', send_sms: 'Send SMS', extract_variable: 'Save a detail', book_meeting: 'Book a meeting', custom: 'Call your API' }

function Box({ icon: I, title, items, tone = 'slate', empty }) {
  return (
    <div className={cx('w-full rounded-xl border p-3', tone === 'brand' ? 'border-brand-300 bg-brand-50 dark:border-brand-800 dark:bg-brand-900/30' : 'border-slate-200 bg-white dark:border-ink-800 dark:bg-ink-900')}>
      <div className="flex items-center gap-2 text-sm font-semibold"><I className="h-4 w-4 text-brand-700" />{title}</div>
      {items?.length ? <div className="mt-1.5 flex flex-wrap gap-1">{items.map((x, i) => <span key={i} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600 dark:bg-ink-800 dark:text-slate-300">{x}</span>)}</div>
        : empty && <div className="mt-1 text-[11px] text-slate-400">{empty}</div>}
    </div>
  )
}
const Down = () => <div className="flex justify-center py-1 text-slate-300"><ArrowDown className="h-4 w-4" /></div>

/** One-page map of how a conversation runs through this agent, from first ring to after the call. */
export default function WorkflowMap({ open, onClose, agent, kbs = [], phones = [] }) {
  if (!agent) return null
  const s = agent.settings || {}
  const fields = (agent.post_call || []).filter((f) => !f.builtin).map((f) => f.key).filter(Boolean)
  const mine = phones.filter((p) => p.inbound_agent_id === agent.id || p.outbound_agent_id === agent.id)
  const chat = agent.channel === 'chat'
  return (
    <Modal open={open} onClose={onClose} size="lg" title="How this agent works" subtitle="From the first ring to what happens after the call. Change any part in the editor.">
      <div className="mx-auto max-w-md">
        <div className="grid grid-cols-2 gap-2">
          <Box icon={chat ? MessageSquare : PhoneIncoming} title={chat ? 'Chat starts' : 'Incoming calls'} items={chat ? ['Website or test chat'] : mine.filter((p) => p.inbound_agent_id === agent.id).map((p) => p.nickname || p.number)} empty="No number answers with this agent" />
          <Box icon={PhoneOutgoing} title={chat ? 'Outgoing' : 'Outgoing calls'} items={chat ? [] : [...mine.filter((p) => p.outbound_agent_id === agent.id).map((p) => p.nickname || p.number), 'Dialer campaigns']} empty="Not used" />
        </div>
        <Down />
        <Box icon={Bot} tone="brand" title={`${agent.name}: ${agent.engine === 'flow' ? 'conversation flow' : 'single prompt'}`}
          items={[agent.welcome_mode === 'user_first' ? 'Caller speaks first' : 'Agent speaks first', `Model ${agent.llm?.model || 'default'}`, agent.language, ...(agent.handbook || []).length ? [`${agent.handbook.length} handbook rules`] : []].filter(Boolean)} />
        <div className="grid grid-cols-2 gap-2 pt-2">
          <Box icon={BookOpen} title="Knowledge" items={(agent.knowledge_base_ids || []).map((id) => kbs.find((k) => k.id === id)?.name || `Knowledge base ${id}`)} empty="None attached" />
          <Box icon={Wrench} title="Actions on the call" items={(agent.functions || []).map((f) => f.name || FN_LABEL[f.type] || f.type)} empty="None" />
        </div>
        <Down />
        <Box icon={ClipboardList} title="After the call: AI notes" items={['Summary', 'Successful?', 'Mood', ...fields]} />
        <Down />
        <div className="grid grid-cols-2 gap-2">
          <Box icon={Brain} title="Contact memory" items={s.memory?.save !== false ? ['Remembers this person next time'] : []} empty="Off" />
          <Box icon={Webhook} title="Webhook" items={s.webhook?.url ? [s.webhook.url.replace(/^https?:\/\//, '').slice(0, 32)] : []} empty="Not set" />
        </div>
      </div>
    </Modal>
  )
}
