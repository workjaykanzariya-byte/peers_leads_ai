import { useEffect, useRef, useState } from 'react'
import { api, post } from '../lib/api'

// True when Peers Leads is opened from another computer (the live site), not on the office PC itself.
export const isRemote = () => !['127.0.0.1', 'localhost'].includes(window.location.hostname)

const W = 1366
const H = 860
const KEYS = ['Backspace', 'Tab', 'Enter', 'Escape', 'Delete', 'ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'Home', 'End']

/**
 * Shows the LinkedIn sign-in window that runs on the office PC, inside the website.
 * The person clicks and types here themselves; their key presses go straight to LinkedIn's page.
 */
export default function RemoteSignIn({ accountId, onClosed }) {
  const [src, setSrc] = useState(null)
  const [note, setNote] = useState('Starting the LinkedIn sign-in window…')
  const box = useRef(null)
  const queue = useRef([])

  useEffect(() => {
    let stop = false
    let last = null
    const loop = async () => {
      while (!stop) {
        try {
          const res = await api(`/linkedin-accounts/${accountId}/remote-frame`, { raw: true })
          if (res.status === 200) {
            const url = URL.createObjectURL(await res.blob())
            setSrc(url)
            setNote(null)
            if (last) URL.revokeObjectURL(last)
            last = url
          } else if (res.status === 409 && last) {
            setNote('The sign-in window has closed.')
          }
        } catch { /* keep trying */ }
        await new Promise((r) => setTimeout(r, 400))
      }
    }
    loop()
    const flush = setInterval(() => {
      if (!queue.current.length) return
      const events = queue.current.splice(0, 50)
      post(`/linkedin-accounts/${accountId}/remote-input`, { events }).catch(() => {})
    }, 120)
    box.current?.focus()
    return () => { stop = true; clearInterval(flush); if (last) URL.revokeObjectURL(last) }
  }, [accountId])

  const send = (e) => {
    const q = queue.current
    const prev = q[q.length - 1]
    if (e.type === 'text' && prev?.type === 'text') prev.text += e.text
    else q.push(e)
  }
  const point = (ev) => {
    const r = ev.currentTarget.getBoundingClientRect()
    return { x: Math.round(((ev.clientX - r.left) / r.width) * W), y: Math.round(((ev.clientY - r.top) / r.height) * H) }
  }

  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-500">This is LinkedIn's sign-in page, running on the office PC. Click into it and type your email, password and any code yourself. When LinkedIn shows your feed, it closes by itself and the account turns Connected.</p>
      <div
        ref={box}
        tabIndex={0}
        className="relative w-full cursor-default overflow-hidden rounded-xl border border-slate-200 bg-slate-50 outline-none focus:ring-2 focus:ring-blue-500 dark:border-ink-700"
        style={{ aspectRatio: `${W} / ${H}` }}
        onClick={(ev) => { box.current?.focus(); send({ type: 'click', ...point(ev) }) }}
        onWheel={(ev) => send({ type: 'wheel', ...point(ev), dy: Math.round(ev.deltaY) })}
        onKeyDown={(ev) => {
          if (ev.ctrlKey || ev.metaKey) return // let paste (Ctrl+V) reach onPaste
          if (KEYS.includes(ev.key)) { ev.preventDefault(); ev.stopPropagation(); send({ type: 'key', key: ev.key }) }
          else if (ev.key.length === 1) { ev.preventDefault(); send({ type: 'text', text: ev.key }) }
        }}
        onPaste={(ev) => { ev.preventDefault(); send({ type: 'text', text: ev.clipboardData.getData('text') }) }}
      >
        {src && <img src={src} alt="LinkedIn sign-in" className="h-full w-full select-none" draggable={false} />}
        {note && <div className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-slate-500">{note}</div>}
      </div>
      <div className="flex justify-end"><button className="btn-secondary" onClick={onClosed}>Close</button></div>
    </div>
  )
}
