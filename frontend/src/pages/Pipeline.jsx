import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { KanbanSquare, Plus, Pencil, Trash2, Flame, MessageSquare, UserPlus, HelpCircle, User } from 'lucide-react'
import AddToPipelineModal from '../components/AddToPipelineModal'
import { get, post, put, del, fullName, timeAgo } from '../lib/api'
import { useAuth } from '../lib/auth'
import { Avatar, Confirm, Empty, IcpBadge, Loading, Modal, PageHeader, AccountPicker, cx, useAction } from '../components/ui'

const COLORS = ['#0ea5e9', '#14b8a6', '#22c55e', '#eab308', '#f97316', '#ef4444', '#8b5cf6', '#ec4899', '#64748b']

function Card({ c, onDrag }) {
  return (
    <div draggable onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(c.id)); onDrag?.(c.id) }} className="cursor-grab rounded-xl border border-slate-200 bg-white p-3 shadow-sm active:cursor-grabbing dark:border-ink-800 dark:bg-ink-900">
      <div className="flex items-start gap-2">
        <Avatar name={fullName(c.contact)} src={c.contact?.avatar_url} size="h-9 w-9 text-xs" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1 truncate text-sm font-semibold">{fullName(c.contact)}{c.hot && <Flame className="h-3.5 w-3.5 shrink-0 text-orange-500" />}</div>
          <div className="truncate text-xs text-slate-500" title={c.contact?.headline}>{c.contact?.job_title || c.contact?.headline}</div>
          {c.contact?.company && <div className="truncate text-xs text-slate-500">{c.contact.company}</div>}
        </div>
        <IcpBadge score={c.contact?.icp_score} />
      </div>
      {c.campaign && <div className="mt-2 inline-block max-w-full truncate rounded-md bg-brand-50 px-1.5 py-0.5 text-[11px] font-medium text-brand-700 dark:bg-brand-900/30">{c.campaign.name}</div>}
      {c.last_message ? <div className="mt-2 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">{c.last_message.direction === 'out' ? 'You: ' : ''}{c.last_message.body}</div>
        : <div className="mt-2 text-xs italic text-slate-400">Added by hand, no messages yet</div>}
      <div className="mt-2 flex items-center justify-between text-[10px] text-slate-400">
        <span>{timeAgo(c.last_message_at)}</span>
        <span className="flex gap-2">
          <Link to={`/contacts?open=${c.contact_id}`} className="flex items-center gap-1 font-semibold text-brand-700 hover:underline"><User className="h-3 w-3" />Contact</Link>
          {c.last_message && <Link to={`/inbox?c=${c.id}`} className="flex items-center gap-1 font-semibold text-brand-700 hover:underline"><MessageSquare className="h-3 w-3" />Chat</Link>}
        </span>
      </div>
    </div>
  )
}

function HowItWorks({ onClose }) {
  const steps = [
    ['Leads arrive on their own', 'When someone replies to a campaign message on LinkedIn, their conversation lands in "New reply" automatically. Replies show up within about 15 minutes while a campaign is running.'],
    ['Or add them yourself', 'Use "Add leads" here, or select people in Contacts and choose "Add to pipeline". Good for warm leads you already talk to.'],
    ['Drag to move them', 'Drag a card to the next stage as the deal moves. Interested, Meeting, Won and Lost also update the contact\'s lead status, which feeds the dashboard and campaign stats.'],
    ['Each card shows', 'Photo, name, title, company, ICP score, the campaign they came from and the latest message. "Contact" opens their details; "Chat" opens the conversation in Inbox.'],
  ]
  return (
    <div className="mb-3 rounded-2xl border border-brand-100 bg-brand-50/60 p-4 text-sm dark:border-ink-800 dark:bg-ink-900">
      <div className="mb-2 flex items-center justify-between"><b>How the pipeline works</b><button className="text-xs text-slate-500 hover:underline" onClick={onClose}>Hide</button></div>
      <div className="grid gap-3 md:grid-cols-4">{steps.map(([t, d], i) => <div key={t}><div className="font-semibold text-brand-700">{i + 1}. {t}</div><div className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{d}</div></div>)}</div>
    </div>
  )
}

export default function Pipeline() {
  const [boards, setBoards] = useState(null)
  const [boardId, setBoardId] = useState(null)
  const [view, setView] = useState(null)
  const [over, setOver] = useState(null)
  const [stageModal, setStageModal] = useState(null)
  const [boardModal, setBoardModal] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const [run, busy] = useAction()
  const [addOpen, setAddOpen] = useState(null)
  const [help, setHelp] = useState(() => localStorage.getItem('pl_pipeline_help') !== '0')

  const member = useAuth().user?.role === 'member'
  const loadBoards = async (select) => { const b = await get('/pipeline/boards'); setBoards(b); setBoardId(select || boardId || b[0]?.id) }
  const [accountId, setAccountId] = useState('')
  const loadView = async () => { if (boardId) setView(await get(`/pipeline/boards/${boardId}${accountId ? `?account_id=${accountId}` : ''}`)) }
  useEffect(() => { loadBoards() }, [])
  useEffect(() => { setView(null); loadView() }, [boardId, accountId])

  const drop = async (stageId, e) => {
    e.preventDefault(); setOver(null)
    const id = Number(e.dataTransfer.getData('text/plain'))
    if (!id) return
    // optimistic move
    setView((v) => {
      const all = [...v.cards, ...v.unassigned]
      const card = { ...all.find((x) => x.id === id), pipeline_stage_id: stageId }
      const rest = (arr) => arr.filter((x) => x.id !== id)
      return stageId ? { ...v, cards: [card, ...rest(v.cards)], unassigned: rest(v.unassigned) } : { ...v, cards: rest(v.cards), unassigned: [card, ...rest(v.unassigned)] }
    })
    await run(() => post(`/conversations/${id}/move`, { pipeline_stage_id: stageId }))
    loadView()
  }

  if (!boards) return <Loading />
  const stages = view?.board?.stages || []
  const col = (key, title, color, cards, stage) => (
    <div key={key} onDragOver={(e) => { e.preventDefault(); setOver(key) }} onDragLeave={() => setOver(null)} onDrop={(e) => drop(stage?.id ?? null, e)}
      className={cx('flex w-72 shrink-0 flex-col rounded-2xl bg-slate-100/70 p-2 dark:bg-ink-950/60', over === key && 'ring-2 ring-brand-500')}>
      <div className="flex items-center gap-2 px-2 py-1.5">
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />
        <span className="flex-1 truncate text-sm font-bold">{title}</span>
        <span className="rounded-full bg-white px-2 text-xs font-semibold text-slate-500 dark:bg-ink-800">{cards.length}</span>
        {stage && <>
          <button className="text-slate-400 hover:text-brand-700" onClick={() => setStageModal({ ...stage })}><Pencil className="h-3.5 w-3.5" /></button>
          <button className="text-slate-400 hover:text-red-600" onClick={() => setConfirm({ title: `Delete the "${stage.name}" stage?`, text: 'Cards in it move to "Not in a stage".', go: () => del(`/pipeline/stages/${stage.id}`) })}><Trash2 className="h-3.5 w-3.5" /></button>
        </>}
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto p-1 scroll-thin">
        {cards.map((c) => <Card key={c.id} c={c} />)}
        {cards.length === 0 && <div className="rounded-xl border-2 border-dashed border-slate-200 p-4 text-center text-xs text-slate-400 dark:border-ink-800">Drop a lead here{stage && <> or <button className="font-semibold text-brand-700 hover:underline" onClick={() => setAddOpen({ stageId: stage.id })}>add one</button></>}</div>}
      </div>
    </div>
  )

  return (
    <div className="mx-auto flex h-[calc(100vh-7.5rem)] max-w-[1600px] flex-col">
      <PageHeader title="Pipeline" subtitle="Leads who reply land here. Drag them between stages as the deal moves." icon={KanbanSquare}
        actions={<>
          {!help && <button className="btn-ghost" onClick={() => { setHelp(true); localStorage.setItem('pl_pipeline_help', '1') }}><HelpCircle className="h-4 w-4" />How it works</button>}
          <AccountPicker value={accountId} onChange={setAccountId} />
          {boardId && !member && <button className="btn-primary" onClick={() => setAddOpen({})}><UserPlus className="h-4 w-4" />Add leads</button>}
          <select className="input w-52" value={boardId || ''} onChange={(e) => setBoardId(Number(e.target.value))}>{boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
          {boardId && !member && <button className="btn-secondary" onClick={() => setBoardModal(boards.find((b) => b.id === boardId))}><Pencil className="h-4 w-4" />Rename</button>}
          {!member && <button className="btn-secondary" onClick={() => setBoardModal({ name: '' })}><Plus className="h-4 w-4" />New board</button>}
          {boardId && !member && <button className="btn-secondary" onClick={() => setStageModal({ name: '', color: COLORS[0], board_id: boardId })}><Plus className="h-4 w-4" />Add stage</button>}
        </>} />
      {help && <HowItWorks onClose={() => { setHelp(false); localStorage.setItem('pl_pipeline_help', '0') }} />}
      {!boardId ? <Empty icon={KanbanSquare} title="No pipeline yet" text="Create a board to track your leads." /> : !view ? <Loading /> : (
        <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto pb-2 scroll-thin">
          {col('none', 'Not in a stage', '#94a3b8', view.unassigned, null)}
          {stages.map((s) => col(s.id, s.name, s.color, view.cards.filter((c) => c.pipeline_stage_id === s.id), s))}
        </div>
      )}

      <Modal open={!!stageModal} onClose={() => setStageModal(null)} title={stageModal?.id ? 'Edit stage' : 'Add stage'} size="sm"
        footer={<button className="btn-primary" disabled={busy || !stageModal?.name} onClick={async () => {
          if (stageModal.id) await run(() => put(`/pipeline/stages/${stageModal.id}`, { name: stageModal.name, color: stageModal.color }), 'Stage saved')
          else await run(() => post(`/pipeline/boards/${boardId}/stages`, { name: stageModal.name, color: stageModal.color }), 'Stage added')
          setStageModal(null); loadView()
        }}>Save</button>}>
        {stageModal && <div className="space-y-3">
          <input className="input" autoFocus placeholder="Stage name, e.g. Proposal sent" value={stageModal.name} onChange={(e) => setStageModal({ ...stageModal, name: e.target.value })} />
          <div className="flex flex-wrap gap-2">{COLORS.map((c) => <button key={c} onClick={() => setStageModal({ ...stageModal, color: c })} className={cx('h-7 w-7 rounded-full', stageModal.color === c && 'ring-2 ring-offset-2 ring-ink-900')} style={{ background: c }} />)}</div>
        </div>}
      </Modal>
      <Modal open={!!boardModal} onClose={() => setBoardModal(null)} title={boardModal?.id ? 'Rename board' : 'New pipeline board'} size="sm"
        footer={<>
          {boardModal?.id && boards.length > 1 && <button className="btn-danger mr-auto" onClick={() => { const b = boardModal; setBoardModal(null); setConfirm({ title: `Delete the "${b.name}" board?`, text: 'Its stages are removed. Conversations stay in the inbox.', go: async () => { await del(`/pipeline/boards/${b.id}`); setBoardId(null); await loadBoards(boards.find((x) => x.id !== b.id)?.id) } }) }}>Delete</button>}
          <button className="btn-primary" disabled={busy || !boardModal?.name} onClick={async () => {
            if (boardModal.id) { await run(() => put(`/pipeline/boards/${boardModal.id}`, { name: boardModal.name }), 'Board renamed'); loadBoards() }
            else { const b = await run(() => post('/pipeline/boards', { name: boardModal.name }), 'Board created'); loadBoards(b.id) }
            setBoardModal(null)
          }}>Save</button>
        </>}>
        {boardModal && <input className="input" autoFocus placeholder="e.g. Partnerships" value={boardModal.name} onChange={(e) => setBoardModal({ ...boardModal, name: e.target.value })} />}
      </Modal>
      <AddToPipelineModal open={!!addOpen} stageId={addOpen?.stageId} onClose={() => setAddOpen(null)} onDone={loadView} />
      <Confirm open={!!confirm} title={confirm?.title} text={confirm?.text} danger confirmLabel="Delete" busy={busy} onClose={() => setConfirm(null)} onConfirm={async () => { await run(confirm.go, 'Deleted'); setConfirm(null); loadView() }} />
    </div>
  )
}
