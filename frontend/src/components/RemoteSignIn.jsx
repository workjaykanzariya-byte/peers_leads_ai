import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api, post } from '../lib/api'

// True when Peers Leads is opened on the live site (the sign-in window then runs on the server).
export const isRemote = () => !['127.0.0.1', 'localhost'].includes(window.location.hostname)

const W = 1366
const H = 860
const KEYS = ['Backspace', 'Tab', 'Enter', 'Escape', 'Delete', 'ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'Home', 'End']

/**
 * Shows the LinkedIn sign-in window that runs on the office PC, inside the website.
 * The person clicks and types here themselves; their key presses go straight to LinkedIn's page.
 */
export default function RemoteSignIn({ accountId, token, onClosed }) {
  const [src, setSrc] = useState(null)
  const [note, setNote] = useState('Starting the LinkedIn sign-in window…')
  const box = useRef(null)
  const queue = useRef([])

  useEffect(() => {
    let stop = false
    let last = null
    const t0 = Date.now()
    const loop = async () => {
      while (!stop) {
        try {
          // With the one-time key the picture comes straight from the sign-in window (fast); else through the API.
          let res = token ? await fetch(`/remote-view/frame?t=${token}`, { cache: 'no-store' }) : await api(`/linkedin-accounts/${accountId}/remote-frame`, { raw: true })
          if (token && res.status === 502) res = { status: 409 } // the window has closed (or is still starting)
          if (res.status === 200) {
            const url = URL.createObjectURL(await res.blob())
            setSrc(url)
            setNote(null)
            if (last) URL.revokeObjectURL(last)
            last = url
          } else if (res.status === 409 && last) {
            setNote('The sign-in window has closed.')
          } else if (!last) {
            setNote(`Starting the LinkedIn sign-in window… ${Math.round((Date.now() - t0) / 1000)} s (this can take up to a minute)`)
          }
        } catch { /* keep trying */ }
        await new Promise((r) => setTimeout(r, token ? 150 : 400))
      }
    }
    loop()
    const flush = setInterval(() => {
      if (!queue.current.length) return
      const events = queue.current.splice(0, 50)
      if (token) fetch(`/remote-view/input?t=${token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(events) }).catch(() => {})
      else post(`/linkedin-accounts/${accountId}/remote-input`, { events }).catch(() => {})
    }, token ? 60 : 120)
    box.current?.focus()
    // Catch typing anywhere on the page while this view is open, whatever has the focus.
    const onKey = (ev) => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return
      if (KEYS.includes(ev.key)) { ev.preventDefault(); ev.stopPropagation(); sendRef.current({ type: 'key', key: ev.key }) }
      else if (ev.key.length === 1) { ev.preventDefault(); ev.stopPropagation(); sendRef.current({ type: 'text', text: ev.key }) }
    }
    const onPaste = (ev) => { ev.preventDefault(); sendRef.current({ type: 'text', text: ev.clipboardData?.getData('text') || '' }) }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('paste', onPaste, true)
    return () => { stop = true; clearInterval(flush); if (last) URL.revokeObjectURL(last); window.removeEventListener('keydown', onKey, true); window.removeEventListener('paste', onPaste, true) }
  }, [accountId, token])

  const sendRef = useRef(null)
  const send = (e) => {
    const q = queue.current
    const prev = q[q.length - 1]
    if (e.type === 'text' && prev?.type === 'text') prev.text += e.text
    else q.push(e)
  }
  sendRef.current = send
  const point = (ev) => {
    const r = ev.currentTarget.getBoundingClientRect()
    return { x: Math.round(((ev.clientX - r.left) / r.width) * W), y: Math.round(((ev.clientY - r.top) / r.height) * H) }
  }

  const close = () => { post(`/linkedin-accounts/${accountId}/remote-close`).catch(() => {}); onClosed?.() }

  return createPortal(
    <div className="fixed inset-0 z-[70] flex flex-col bg-ink-950/90 p-3 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-white">
        <div>
          <div className="text-base font-semibold">Sign in to LinkedIn</div>
          <div className="text-xs text-slate-300">Click the email box in the page below, wait a second, then type. Do the same for the password. Type any code LinkedIn asks for the same way. When LinkedIn shows your feed, this closes by itself and the account turns Connected.</div>
        </div>
        <button className="btn-secondary" onClick={close}>Close</button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <div
          ref={box}
          tabIndex={0}
          className="relative cursor-default overflow-hidden rounded-xl bg-white shadow-2xl outline-none focus:ring-2 focus:ring-blue-500"
          style={{ aspectRatio: `${W} / ${H}`, width: `min(100%, calc((100vh - 110px) * ${W / H}))` }}
          onClick={(ev) => { box.current?.focus(); send({ type: 'click', ...point(ev) }) }}
          onWheel={(ev) => send({ type: 'wheel', ...point(ev), dy: Math.round(ev.deltaY) })}
        >
          {src && <img src={src} alt="LinkedIn sign-in" className="h-full w-full select-none" draggable={false} />}
          {note && <div className="absolute inset-0 flex items-center justify-center bg-white/80 p-4 text-center text-sm text-slate-600">{note}</div>}
        </div>
      </div>
    </div>,
    document.body,
  )
}
