import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Sparkles, Send, Plus, MessageSquare, Trash2, Bot, ArrowRight, Globe } from 'lucide-react'
import { del, get, post, timeAgo } from '../lib/api'
import { Loading, Spinner, cx, useAction, useLoad } from '../components/ui'
import { LANGUAGES } from './AgentEditor'

function Md({ text }) {
  // Small markdown: **bold** and "- " bullets.
  return text.split('\n').map((l, i) => {
    const html = l.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    if (l.startsWith('- ')) return <li key={i} className="ml-4 list-disc" dangerouslySetInnerHTML={{ __html: html.slice(2) }} />
    return l.trim() ? <p key={i} dangerouslySetInnerHTML={{ __html: html }} /> : <div key={i} className="h-2" />
  })
}

export default function Home() {
  const { data: chats, reload } = useLoad(() => get('/builder'), [])
  const [chat, setChat] = useState(null)
  const [text, setText] = useState('')
  const [lang, setLang] = useState('en-IN')
  const [run, busy] = useAction()
  const bottom = useRef(null)

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth' }) }, [chat?.messages?.length, busy])

  const open = (id) => get(`/builder/${id}`).then(setChat)
  const start = async (first) => {
    const c = await run(() => post('/builder'))
    setChat(c)
    if (first) send(first, null, c)
    reload()
  }
  const send = async (t, goal, c = chat) => {
    if (!c) return start(t)
    const optimistic = { ...c, messages: [...c.messages, { role: 'user', text: t || '…' }] }
    setChat(optimistic)
    setText('')
    try {
      const r = await run(() => post(`/builder/${c.id}/send`, { text: t, goal, language: lang }))
      setChat(r)
      reload()
    } catch { setChat(c) }
  }
  const last = chat?.messages?.[chat.messages.length - 1]

  return (
    <div className="-mx-6 -my-6 flex h-[calc(100vh-3.5rem)]">
      <div className="w-64 shrink-0 overflow-y-auto border-r border-slate-200 bg-white p-3 scroll-thin dark:border-ink-800 dark:bg-ink-900">
        <button className="btn-primary mb-3 w-full" onClick={() => setChat(null)}><Plus className="h-4 w-4" />New chat</button>
        <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">Earlier chats</div>
        {!chats ? <Loading /> : chats.map((c) => (
          <div key={c.id} className={cx('group flex items-center rounded-xl', chat?.id === c.id ? 'bg-brand-50 dark:bg-ink-800' : 'hover:bg-slate-50 dark:hover:bg-ink-800')}>
            <button className="min-w-0 flex-1 px-3 py-2 text-left" onClick={() => open(c.id)}><div className="truncate text-sm font-medium">{c.title}</div><div className="text-[11px] text-slate-400">{timeAgo(c.updated_at)}</div></button>
            <button className="px-2 opacity-0 group-hover:opacity-100" title="Delete chat" onClick={() => del(`/builder/${c.id}`).then(() => { if (chat?.id === c.id) setChat(null); reload() })}><Trash2 className="h-3.5 w-3.5 text-slate-400" /></button>
          </div>
        ))}
        {chats && !chats.length && <p className="px-2 text-xs text-slate-400">No chats yet</p>}
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex-1 overflow-y-auto scroll-thin">
          {!chat ? (
            <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center px-6 text-center">
              <div className="mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-brand-700 text-white"><Sparkles className="h-7 w-7" /></div>
              <h1 className="text-2xl font-bold">Build a voice agent with AI</h1>
              <p className="mt-2 text-slate-500">Share your website. We read it, ask what the agent should do, and build a ready agent with its knowledge base.</p>
              <form className="mt-6 flex w-full gap-2" onSubmit={(e) => { e.preventDefault(); text.trim() && start(text.trim()) }}>
                <div className="relative flex-1"><Globe className="absolute left-3 top-3 h-4 w-4 text-slate-400" /><input className="input h-11 pl-9" autoFocus placeholder="yourcompany.com, or describe your business" value={text} onChange={(e) => setText(e.target.value)} /></div>
                <button className="btn-primary h-11" disabled={busy || !text.trim()}>{busy ? <Spinner /> : <ArrowRight className="h-4 w-4" />}Start</button>
              </form>
              <div className="mt-3 flex items-center gap-2 text-xs text-slate-500">Agent language<select className="input h-7 w-auto py-0 text-xs" value={lang} onChange={(e) => setLang(e.target.value)}>{LANGUAGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
              <p className="mt-6 text-xs text-slate-400">Or <Link to="/agents" className="font-semibold text-brand-700">create an agent from a template</Link>.</p>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-4 px-6 py-6">
              {chat.messages.map((m, i) => (
                <div key={i} className={cx('flex gap-3', m.role === 'user' && 'justify-end')}>
                  {m.role === 'assistant' && <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-700 text-white"><Sparkles className="h-4 w-4" /></span>}
                  <div className={cx('max-w-[80%] space-y-1 rounded-2xl px-4 py-3 text-sm', m.role === 'user' ? 'bg-brand-700 text-white' : 'card')}>
                    <Md text={m.text || ''} />
                    {m.kind === 'ask_goal' && i === chat.messages.length - 1 && (
                      <div className="mt-3 space-y-1.5">
                        {Object.entries(m.goals || {}).map(([k, l]) => <button key={k} disabled={busy} onClick={() => send('', k)} className="block w-full rounded-xl border border-slate-200 px-3 py-2 text-left text-sm hover:border-brand-400 hover:bg-brand-50 dark:border-ink-800 dark:hover:bg-ink-800">{l}</button>)}
                        <p className="pt-1 text-xs text-slate-500">Or type something else below.</p>
                      </div>
                    )}
                    {m.agent_id && <Link to={`/agents/${m.agent_id}`} className="btn-primary btn-sm mt-3"><Bot className="h-3.5 w-3.5" />Open and test the agent</Link>}
                  </div>
                </div>
              ))}
              {busy && <div className="flex items-center gap-2 text-sm text-slate-500"><Spinner />{last?.kind === 'ask_goal' || chat.state?.step === 'goal' ? 'Writing your agent… this takes about a minute on your own AI.' : 'Reading your website… this can take a minute.'}</div>}
              <div ref={bottom} />
            </div>
          )}
        </div>
        {chat && (
          <form className="border-t border-slate-200 bg-white p-3 dark:border-ink-800 dark:bg-ink-900" onSubmit={(e) => { e.preventDefault(); text.trim() && send(text.trim(), chat.state?.step === 'goal' ? 'other' : null) }}>
            <div className="mx-auto flex max-w-3xl gap-2">
              <input className="input" placeholder={chat.state?.step === 'site' ? 'Your website or a description' : chat.state?.step === 'goal' ? 'Describe what the agent should do' : 'Message'} value={text} onChange={(e) => setText(e.target.value)} disabled={busy} />
              <button className="btn-primary" disabled={busy || !text.trim()}><Send className="h-4 w-4" /></button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
