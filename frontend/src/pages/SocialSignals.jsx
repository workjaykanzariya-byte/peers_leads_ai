import { useEffect, useState } from 'react'
import { Radar, Plus, Play, Trash2, Users, PenLine, ThumbsUp, MessageCircle, ExternalLink, Megaphone, Hash, UserRound, FileText } from 'lucide-react'
import { get, post, put, del, qs, timeAgo } from '../lib/api'
import { useOutletContext } from 'react-router-dom'
import { Avatar, Badge, Confirm, Empty, Field, IcpBadge, Loading, Modal, PageHeader, Pagination, Segmented, Stat, Toggle, cx, useAction } from '../components/ui'
import { AddToCampaignModal } from './Contacts'

const TYPES = [
  { value: 'keyword', label: 'Keyword', icon: Megaphone, hint: 'Posts that mention words like "hiring sales" or "looking for a CFO".' },
  { value: 'hashtag', label: 'Hashtag', icon: Hash, hint: 'Posts using a hashtag, e.g. #smallbusiness.' },
  { value: 'profile', label: 'Profile', icon: UserRound, hint: 'Posts by a person or company page (paste the LinkedIn URL).' },
  { value: 'post', label: 'Single post', icon: FileText, hint: 'Everyone who reacted or commented on one post (paste the post URL).' },
]

export default function SocialSignals() {
  const { safety } = useOutletContext() || {}
  const [data, setData] = useState(null)
  const [view, setView] = useState('signals')
  const [posts, setPosts] = useState(null)
  const [page, setPage] = useState(1)
  const [signalFilter, setSignalFilter] = useState('')
  const [add, setAdd] = useState(null)
  const [accounts, setAccounts] = useState([])
  const [confirm, setConfirm] = useState(null)
  const [selected, setSelected] = useState([])
  const [campaignOpen, setCampaignOpen] = useState(false)
  const [run, busy] = useAction()

  const load = async () => setData(await get('/social-signals'))
  const loadPosts = async () => setPosts(await get(`/social-signals/posts${qs({ page, signal_id: signalFilter })}`))
  useEffect(() => { load(); get('/linkedin-accounts').then(setAccounts) }, [])
  useEffect(() => { if (view === 'posts') loadPosts() }, [view, page, signalFilter])

  if (!data) return <Loading />
  const s = data.stats
  const toggleSel = (ids) => { const all = ids.every((i) => selected.includes(i)); setSelected(all ? selected.filter((x) => !ids.includes(x)) : [...new Set([...selected, ...ids])]) }

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title="Social signals" subtitle="Find people who are talking about your topic on LinkedIn: post authors, people who react and people who comment. They become warm leads you can add to a campaign." icon={Radar}
        actions={<button className="btn-primary" onClick={() => setAdd({ name: '', type: 'keyword', query: '', capture: ['creators', 'likers', 'commenters'], linkedin_account_id: accounts[0]?.id || '' })}><Plus className="h-4 w-4" />Add signal</button>} />
      {!safety?.live_mode && <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-900/20 dark:text-amber-200">Simulation mode: signals capture realistic sample posts and people so you can try the flow. In Live mode the browser account searches LinkedIn.</div>}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="People captured" value={s.contacts} icon={Users} />
        <Stat label="Post authors" value={s.creators} icon={PenLine} color="text-sky-700 bg-sky-50" />
        <Stat label="Reacted" value={s.likers} icon={ThumbsUp} color="text-violet-700 bg-violet-50" />
        <Stat label="Commented" value={s.commenters} icon={MessageCircle} color="text-amber-700 bg-amber-50" />
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Segmented value={view} onChange={(v) => { setView(v); setSelected([]) }} options={[{ value: 'signals', label: `Signals (${data.signals.length})` }, { value: 'posts', label: 'Posts and people' }]} />
        {view === 'posts' && <select className="input w-56" value={signalFilter} onChange={(e) => { setSignalFilter(e.target.value); setPage(1) }}><option value="">All signals</option>{data.signals.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}
        {selected.length > 0 && <button className="btn-primary ml-auto" onClick={() => setCampaignOpen(true)}><Plus className="h-4 w-4" />Add {selected.length} to a campaign</button>}
      </div>

      {view === 'signals' ? (
        data.signals.length === 0 ? <div className="card"><Empty icon={Radar} title="No signals yet" text="Add a keyword, hashtag, profile or post to start capturing warm leads." /></div> : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {data.signals.map((sig) => {
              const T = TYPES.find((t) => t.value === sig.type) || TYPES[0]
              return (
                <div key={sig.id} className="card p-4">
                  <div className="flex items-start gap-3">
                    <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-700 dark:bg-ink-800"><T.icon className="h-5 w-5" /></div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-bold">{sig.name}</div>
                      <div className="truncate text-xs text-slate-500">{T.label}: {sig.query}</div>
                    </div>
                    <Toggle checked={sig.active} onChange={async (v) => { await run(() => put(`/social-signals/${sig.id}`, { active: v }), v ? 'Signal on' : 'Signal paused'); load() }} />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1">{(sig.capture || []).map((c) => <Badge key={c} color="teal">{c}</Badge>)}</div>
                  <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                    <span>{sig.posts_count} posts · last run {sig.last_run_at ? timeAgo(sig.last_run_at) : 'never'}</span>
                    <div className="flex gap-1">
                      <button className="btn-secondary btn-sm" disabled={busy} onClick={async () => { const r = await run(() => post(`/social-signals/${sig.id}/run`)); if (r) { load(); } }}><Play className="h-3.5 w-3.5" />Run now</button>
                      <button className="btn-ghost btn-sm" onClick={() => { setSignalFilter(String(sig.id)); setView('posts') }}>View</button>
                      <button className="btn-ghost btn-sm text-red-600" onClick={() => setConfirm(sig)}><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )
      ) : !posts ? <Loading /> : posts.data.length === 0 ? <div className="card"><Empty icon={FileText} title="No posts captured yet" text="Run a signal to capture posts." /></div> : (
        <div className="space-y-3">
          {posts.data.map((p) => {
            const ids = p.engagements.map((e) => e.contact_id)
            return (
              <div key={p.id} className="card p-4">
                <div className="flex items-start gap-3">
                  <Avatar name={p.author_name || '?'} size="h-10 w-10 text-sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><span className="font-bold">{p.author_name}</span>{p.intent && <Badge color={p.intent === 'high' ? 'green' : p.intent === 'medium' ? 'amber' : 'gray'}>{p.intent} intent</Badge>}<span className="text-xs text-slate-400">{timeAgo(p.posted_at)} · {p.signal?.name}</span></div>
                    <div className="truncate text-xs text-slate-500">{p.author_headline}</div>
                    <p className="mt-2 whitespace-pre-wrap text-sm">{p.content}</p>
                    <div className="mt-2 flex items-center gap-4 text-xs text-slate-500"><span className="flex items-center gap-1"><ThumbsUp className="h-3.5 w-3.5" />{p.likes}</span><span className="flex items-center gap-1"><MessageCircle className="h-3.5 w-3.5" />{p.comments}</span>{p.post_url && <a className="flex items-center gap-1 hover:text-brand-700" href={p.post_url} target="_blank" rel="noreferrer"><ExternalLink className="h-3.5 w-3.5" />Post</a>}</div>
                  </div>
                </div>
                {p.engagements.length > 0 && (
                  <div className="mt-3 rounded-xl bg-slate-50 p-2 dark:bg-ink-950/40">
                    <div className="mb-1 flex items-center justify-between px-1 text-xs font-semibold text-slate-500"><span>{p.engagements.length} people captured</span><button className="hover:text-brand-700" onClick={() => toggleSel(ids)}>{ids.every((i) => selected.includes(i)) ? 'Unselect all' : 'Select all'}</button></div>
                    <div className="grid gap-1 md:grid-cols-2">
                      {p.engagements.map((e) => (
                        <label key={e.id} className={cx('flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-white dark:hover:bg-ink-800', selected.includes(e.contact_id) && 'bg-white dark:bg-ink-800')}>
                          <input type="checkbox" checked={selected.includes(e.contact_id)} onChange={() => toggleSel([e.contact_id])} />
                          <span className="min-w-0 flex-1"><span className="font-semibold">{e.contact?.first_name} {e.contact?.last_name}</span><span className="block truncate text-xs text-slate-500">{e.contact?.headline}</span></span>
                          <Badge color={e.type === 'creator' ? 'blue' : e.type === 'commenter' ? 'amber' : 'violet'}>{e.type}</Badge>
                          <IcpBadge score={e.contact?.icp_score} />
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
          <Pagination meta={posts} onPage={setPage} />
        </div>
      )}

      <Modal open={!!add} onClose={() => setAdd(null)} title="Add a social signal" subtitle="Captured people go into a new contact list named after the signal." footer={<button className="btn-primary" disabled={busy || !add?.name || !add?.query} onClick={async () => { await run(() => post('/social-signals', { ...add, linkedin_account_id: add.linkedin_account_id || null }), 'Signal added and first run done'); setAdd(null); load() }}>Add and run</button>}>
        {add && <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">{TYPES.map((t) => <button key={t.value} onClick={() => setAdd({ ...add, type: t.value })} className={cx('flex flex-col items-center gap-1 rounded-xl border p-3 text-xs font-semibold', add.type === t.value ? 'border-brand-500 bg-brand-50 text-brand-800 dark:bg-ink-800' : 'border-slate-200 dark:border-ink-800')}><t.icon className="h-5 w-5" />{t.label}</button>)}</div>
          <p className="text-xs text-slate-500">{TYPES.find((t) => t.value === add.type)?.hint}</p>
          <Field label="Name"><input className="input" placeholder="e.g. Founders hiring sales" value={add.name} onChange={(e) => setAdd({ ...add, name: e.target.value })} /></Field>
          <Field label={add.type === 'profile' || add.type === 'post' ? 'LinkedIn URL' : add.type === 'hashtag' ? 'Hashtag' : 'Keywords'}><input className="input" placeholder={add.type === 'hashtag' ? '#smallbusiness' : add.type === 'keyword' ? 'hiring sales manager' : 'https://www.linkedin.com/…'} value={add.query} onChange={(e) => setAdd({ ...add, query: e.target.value })} /></Field>
          <Field label="Capture">
            <div className="flex flex-wrap gap-4">{[['creators', 'Post authors'], ['likers', 'People who react'], ['commenters', 'People who comment']].map(([k, l]) => <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={add.capture.includes(k)} onChange={() => setAdd({ ...add, capture: add.capture.includes(k) ? add.capture.filter((x) => x !== k) : [...add.capture, k] })} />{l}</label>)}</div>
          </Field>
          <Field label="LinkedIn account used to search"><select className="input" value={add.linkedin_account_id} onChange={(e) => setAdd({ ...add, linkedin_account_id: e.target.value })}><option value="">First available</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
        </div>}
      </Modal>
      <Confirm open={!!confirm} danger title={`Delete "${confirm?.name}"?`} text="Captured contacts stay in your contacts." confirmLabel="Delete" busy={busy} onClose={() => setConfirm(null)} onConfirm={async () => { await run(() => del(`/social-signals/${confirm.id}`), 'Signal deleted'); setConfirm(null); load() }} />
      <AddToCampaignModal open={campaignOpen} onClose={() => { setCampaignOpen(false); setSelected([]) }} contactIds={selected} />
    </div>
  )
}
