import { Children, createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Loader2, Inbox as InboxIcon, CheckCircle2, AlertTriangle, Info, ChevronLeft, ChevronRight, ChevronDown, Eye, EyeOff, KeyRound } from 'lucide-react'

import { get as apiGet } from '../lib/api'

export const cx = (...a) => a.filter(Boolean).join(' ')

export function Spinner({ className = 'h-4 w-4' }) {
  return <Loader2 className={cx('animate-spin', className)} />
}

export function PageHeader({ title, subtitle, actions, icon: Icon }) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-start gap-3">
        {Icon && <div className="mt-0.5 grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-700 dark:bg-ink-800 dark:text-brand-300"><Icon className="h-5 w-5" /></div>}
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Modal({ open, onClose, title, subtitle, children, footer, size = 'md' }) {
  useEffect(() => {
    if (!open) return
    const h = (e) => e.key === 'Escape' && onClose?.()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [open, onClose])
  if (!open) return null
  const w = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' }[size]
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink-950/50 p-4 pt-[6vh] backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={cx('card w-full shadow-2xl', w)}>
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 dark:border-ink-800">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{title}</h3>
            {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
          </div>
          <button className="btn-ghost btn-sm" onClick={onClose} aria-label="Close"><X className="h-4 w-4" /></button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-5 py-4 scroll-thin">{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-3 dark:border-ink-800">{footer}</div>}
      </div>
    </div>
  )
}

export function Drawer({ open, onClose, title, children, width = 'max-w-xl' }) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-ink-950/40" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={cx('h-full w-full overflow-y-auto bg-white shadow-2xl scroll-thin dark:bg-ink-900', width)}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white/95 px-5 py-3 backdrop-blur dark:border-ink-800 dark:bg-ink-900/95">
          <h3 className="font-bold">{title}</h3>
          <button className="btn-ghost btn-sm" onClick={onClose}><X className="h-4 w-4" /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  )
}

export function Empty({ icon: Icon = InboxIcon, title, text, action }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-ink-800"><Icon className="h-6 w-6" /></div>
      <div className="font-semibold text-slate-800 dark:text-slate-100">{title}</div>
      {text && <p className="mt-1 max-w-sm text-sm text-slate-500">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Toggle({ checked, onChange, label, description, disabled }) {
  return (
    <label className={cx('flex items-start gap-3', disabled ? 'opacity-60' : 'cursor-pointer')}>
      <button type="button" disabled={disabled} onClick={() => onChange(!checked)}
        className={cx('relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition', checked ? 'bg-brand-600' : 'bg-slate-300 dark:bg-ink-800')}>
        <span className={cx('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition', checked ? 'left-[18px]' : 'left-0.5')} />
      </button>
      {(label || description) && <span><span className="block text-sm font-semibold">{label}</span>{description && <span className="block text-xs text-slate-500">{description}</span>}</span>}
    </label>
  )
}

export function Field({ label, hint, children, className }) {
  return <div className={className}><label className="label">{label}</label>{children}{hint && <p className="hint">{hint}</p>}</div>
}

export function Segmented({ value, onChange, options }) {
  return (
    <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-ink-950">
      {options.map((o) => {
        const v = typeof o === 'string' ? o : o.value
        const l = typeof o === 'string' ? o : o.label
        return <button key={v} type="button" onClick={() => onChange(v)} className={cx('pill capitalize', value === v && 'pill-active')}>{l}</button>
      })}
    </div>
  )
}

export function Tabs({ tabs, value, onChange, className }) {
  return (
    <div className={cx('flex gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-200 dark:border-ink-800', className)}>
      {tabs.map((t) => (
        <button key={t.value} onClick={() => onChange(t.value)} className={cx('tab flex items-center gap-1.5', value === t.value && 'tab-active')}>
          {t.icon && <t.icon className="h-4 w-4" />}{t.label}
          {t.count !== undefined && <span className="rounded-full bg-slate-100 px-1.5 text-[11px] text-slate-600 dark:bg-ink-800 dark:text-slate-300">{t.count}</span>}
        </button>
      ))}
    </div>
  )
}

const tone = {
  gray: 'bg-slate-100 text-slate-600 dark:bg-ink-800 dark:text-slate-300',
  green: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300',
  teal: 'bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-200',
  amber: 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300',
  red: 'bg-rose-50 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300',
  blue: 'bg-sky-50 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300',
  violet: 'bg-violet-50 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300',
}
export function Badge({ color = 'gray', children, className }) {
  return <span className={cx('badge', tone[color], className)}>{children}</span>
}

export const STATUS_COLORS = {
  connected: 'green', running: 'green', completed: 'blue', paused: 'amber', draft: 'gray', archived: 'gray',
  expired: 'red', signed_out: 'red', pending: 'amber', withdrawn: 'gray', none: 'gray',
  queued: 'gray', in_progress: 'teal', waiting: 'amber', replied: 'violet', skipped: 'gray', failed: 'red',
  new: 'gray', contacted: 'blue', interested: 'green', not_interested: 'red', meeting: 'violet', won: 'green', lost: 'red',
  question: 'blue', objection: 'amber', out_of_office: 'gray', needs_answer: 'red', conversation: 'teal',
  done: 'green', simulated: 'teal', sent: 'green', cancelled: 'gray',
}
export const label = (s) => (s || '').replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())
export function StatusBadge({ status }) {
  return <Badge color={STATUS_COLORS[status] || 'gray'}>{label(status)}</Badge>
}

export function IcpBadge({ score }) {
  if (score === null || score === undefined) return <span className="text-xs text-slate-400">—</span>
  const c = score >= 75 ? 'bg-emerald-500' : score >= 50 ? 'bg-brand-500' : score >= 30 ? 'bg-amber-500' : 'bg-rose-400'
  return (
    <div className="flex items-center gap-2" title={`ICP score ${score}/100`}>
      <div className="h-1.5 w-14 overflow-hidden rounded-full bg-slate-100 dark:bg-ink-800"><div className={cx('h-full rounded-full', c)} style={{ width: `${score}%` }} /></div>
      <span className="text-xs font-semibold tabular-nums">{score}</span>
    </div>
  )
}

const avatarColors = ['bg-teal-100 text-teal-800', 'bg-sky-100 text-sky-800', 'bg-violet-100 text-violet-800', 'bg-amber-100 text-amber-800', 'bg-rose-100 text-rose-800', 'bg-emerald-100 text-emerald-800']
export function Avatar({ name = '?', src, size = 'h-8 w-8 text-xs' }) {
  const initials = name.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '?'
  const color = avatarColors[(name.charCodeAt(0) || 0) % avatarColors.length]
  const [broken, setBroken] = useState(false)
  // LinkedIn photo links expire after a few weeks: fall back to initials when one stops loading.
  if (src && !broken) return <img src={src} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} className={cx('shrink-0 rounded-full object-cover', size)} />
  return <div className={cx('grid shrink-0 place-items-center rounded-full font-bold', color, size)}>{initials}</div>
}

export function Stat({ label, value, sub, icon: Icon, color = 'text-brand-700 bg-brand-50', onClick, active }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag onClick={onClick} title={onClick ? `Show who: ${label}` : undefined} className={cx('card flex items-center gap-3 p-4 text-left', onClick && 'cursor-pointer transition hover:ring-2 hover:ring-brand-300', active && 'ring-2 ring-brand-500')}>
      {Icon && <div className={cx('grid h-10 w-10 place-items-center rounded-xl dark:bg-ink-800', color)}><Icon className="h-5 w-5" /></div>}
      <div className="min-w-0">
        <div className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">{value}</div>
        <div className="truncate text-xs font-medium text-slate-500">{label}{sub && <span className="ml-1 text-slate-400">{sub}</span>}</div>
      </div>
    </Tag>
  )
}

export function Pagination({ meta, onPage }) {
  if (!meta || meta.total === undefined) return null
  return (
    <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-xs text-slate-500 dark:border-ink-800">
      <span>Showing {meta.from || 0} to {meta.to || 0} of {meta.total}</span>
      <div className="flex items-center gap-1">
        <button className="btn-secondary btn-sm" disabled={meta.current_page <= 1} onClick={() => onPage(meta.current_page - 1)}><ChevronLeft className="h-3.5 w-3.5" /></button>
        <span className="px-2">Page {meta.current_page} of {meta.last_page}</span>
        <button className="btn-secondary btn-sm" disabled={meta.current_page >= meta.last_page} onClick={() => onPage(meta.current_page + 1)}><ChevronRight className="h-3.5 w-3.5" /></button>
      </div>
    </div>
  )
}

/* ---------- Toasts ---------- */
const ToastCtx = createContext(() => {})
export function ToastProvider({ children }) {
  const [items, setItems] = useState([])
  const push = useCallback((msg, kind = 'success') => {
    const id = Math.random()
    setItems((x) => [...x, { id, msg, kind }])
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 4200)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed bottom-4 right-4 z-[60] flex w-80 flex-col gap-2">
        {items.map((t) => {
          const I = t.kind === 'error' ? AlertTriangle : t.kind === 'info' ? Info : CheckCircle2
          return (
            <div key={t.id} className={cx('card flex items-start gap-2 px-4 py-3 text-sm shadow-lg', t.kind === 'error' && 'border-rose-200')}>
              <I className={cx('mt-0.5 h-4 w-4 shrink-0', t.kind === 'error' ? 'text-rose-600' : 'text-brand-600')} />
              <span>{t.msg}</span>
            </div>
          )
        })}
      </div>
    </ToastCtx.Provider>
  )
}
export const useToast = () => useContext(ToastCtx)

/** Runs an async action, shows success/error toast. */
export function useAction() {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const run = useCallback(async (fn, success) => {
    setBusy(true)
    try {
      const r = await fn()
      if (success) toast(typeof success === 'function' ? success(r) : success)
      return r
    } catch (e) {
      toast(e.message || 'Something went wrong', 'error')
      throw e
    } finally {
      setBusy(false)
    }
  }, [toast])
  return [run, busy]
}

export function useLoad(fn, deps = []) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const reload = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try { setData(await fn()); setError(null) } catch (e) { setError(e) } finally { setLoading(false) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  useEffect(() => { reload() }, [reload])
  return { data, loading, error, reload, setData }
}

export function Loading() {
  return <div className="flex items-center justify-center py-16 text-slate-400"><Spinner className="h-6 w-6" /></div>
}

export function Confirm({ open, title, text, confirmLabel = 'Confirm', danger, onConfirm, onClose, busy }) {
  return (
    <Modal open={open} onClose={onClose} title={title} size="sm" footer={<>
      <button className="btn-secondary" onClick={onClose}>Cancel</button>
      <button className={danger ? 'btn-danger' : 'btn-primary'} disabled={busy} onClick={onConfirm}>{busy && <Spinner />}{confirmLabel}</button>
    </>}>
      <p className="text-sm text-slate-600 dark:text-slate-300">{text}</p>
    </Modal>
  )
}

// The panel is drawn on top of the whole page (not inside its column), so a narrow or scrolling column can never cut it off.
export function Menu({ trigger, children, align = 'right', full = false }) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState(null)
  const anchor = useRef(null)
  const panel = useRef(null)
  useLayoutEffect(() => {
    if (!open) { setPos(null); return }
    const place = () => {
      const r = anchor.current?.getBoundingClientRect()
      if (!r || !panel.current) return
      const gap = 4, edge = 8
      const w = full ? r.width : panel.current.offsetWidth
      const h = panel.current.scrollHeight + 2
      const below = window.innerHeight - r.bottom - gap - edge
      const above = r.top - gap - edge
      const up = h > below && above > below
      const maxHeight = Math.max(120, up ? above : below)
      setPos({
        left: Math.max(edge, Math.min(full || align === 'left' ? r.left : r.right - w, window.innerWidth - w - edge)),
        top: up ? Math.max(edge, r.top - gap - Math.min(h, maxHeight)) : r.bottom + gap,
        maxHeight,
        ...(full ? { width: r.width } : {}),
      })
    }
    place()
    const outside = (e) => { if (!panel.current?.contains(e.target) && !anchor.current?.contains(e.target)) setOpen(false) }
    const esc = (e) => e.key === 'Escape' && setOpen(false)
    const moved = (e) => { if (!panel.current?.contains(e.target)) place() }
    const size = new ResizeObserver(place)
    size.observe(panel.current)
    window.addEventListener('pointerdown', outside)
    window.addEventListener('keydown', esc)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', moved, true)
    return () => {
      size.disconnect()
      window.removeEventListener('pointerdown', outside)
      window.removeEventListener('keydown', esc)
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', moved, true)
    }
  }, [open, align, full])
  return (
    <div className="relative">
      <div ref={anchor} onClick={() => setOpen((o) => !o)}>{trigger}</div>
      {open && createPortal(
        <div ref={panel} onClick={() => setOpen(false)} style={pos || { left: 0, top: 0, visibility: 'hidden' }}
          className="card fixed z-[55] min-w-48 max-w-[calc(100vw-16px)] overflow-y-auto p-1 text-slate-700 shadow-xl scroll-thin dark:border-ink-700 dark:text-slate-200">{children}</div>,
        document.body,
      )}
    </div>
  )
}
export function MenuItem({ icon: Icon, children, onClick, danger }) {
  return <button onClick={onClick} className={cx('flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors', danger ? 'text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/20' : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-ink-800 dark:hover:text-white')}>{Icon && <Icon className="h-4 w-4 shrink-0 text-slate-400" />}{children}</button>
}

/** "All accounts / one LinkedIn account" picker. Hidden while there is only one account. */
export function AccountPicker({ value, onChange, className }) {
  const [accounts, setAccounts] = useState([])
  useEffect(() => { apiGet('/linkedin-accounts').then((a) => setAccounts(Array.isArray(a) ? a : [])).catch(() => {}) }, [])
  if (accounts.length < 2) return null
  return (
    <select className={cx('input w-48', className)} value={value || ''} onChange={(e) => onChange(e.target.value)} title="Show one LinkedIn account">
      <option value="">All LinkedIn accounts</option>
      {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
    </select>
  )
}

/**
 * Drop-in replacement for <select> with a search box: same <option> children, same onChange(e) with e.target.value.
 * `custom` lets the person use what they typed when it isn't in the list (e.g. a small town).
 */
function flatOptions(children, out = []) {
  Children.forEach(children, (ch) => {
    if (!ch) return
    if (ch.type === 'option') out.push({ value: String(ch.props.value ?? ''), label: String(Children.toArray(ch.props.children).join('')), disabled: !!ch.props.disabled })
    else if (ch.props?.children) flatOptions(ch.props.children, out)
  })
  return out
}
export function Select({ value, onChange, children, className, disabled, custom, placeholder = 'Type to search…', title }) {
  const opts = flatOptions(children)
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const box = useRef(null)
  useEffect(() => {
    if (!open) return
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])
  const cur = opts.find((o) => o.value === String(value ?? ''))
  const n = q.trim().toLowerCase()
  const hits = (n ? opts.filter((o) => o.label.toLowerCase().includes(n)) : opts)
    .sort((a, b) => (n ? (b.label.toLowerCase().startsWith(n) - a.label.toLowerCase().startsWith(n)) : 0))
  const shown = hits.slice(0, 200)
  const pick = (v) => { setOpen(false); setQ(''); onChange?.({ target: { value: v } }) }
  return (
    <div ref={box} className={cx('relative', className?.match(/\bw-\S+/)?.[0])} title={title}>
      <button type="button" disabled={disabled} className={cx('input flex items-center justify-between gap-2 text-left', className?.replace(/\binput\b/, '').replace(/\bw-\S+/, ''))} onClick={() => setOpen(!open)}>
        <span className={cx('truncate', !cur && 'text-slate-400')}>{cur ? cur.label : (value || 'Choose…')}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-full min-w-56 rounded-xl border border-slate-200 bg-white p-1 shadow-lg dark:border-ink-700 dark:bg-ink-900">
          <input autoFocus className="input mb-1 h-8 text-sm" placeholder={placeholder} value={q} onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (shown[0]) pick(shown[0].value); else if (custom && q.trim()) pick(q.trim()) } if (e.key === 'Escape') setOpen(false) }} />
          <div className="max-h-64 overflow-y-auto scroll-thin">
            {shown.map((o) => (
              <button type="button" key={o.value + o.label} disabled={o.disabled} onClick={() => pick(o.value)}
                className={cx('block w-full truncate rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-slate-100 disabled:opacity-40 dark:hover:bg-ink-800', o.value === String(value ?? '') && 'bg-brand-50 font-medium text-brand-800 dark:bg-brand-900/30 dark:text-brand-200')}>{o.label}</button>
            ))}
            {hits.length > shown.length && <div className="px-2.5 py-1.5 text-xs text-slate-400">{hits.length - shown.length} more… keep typing</div>}
            {!hits.length && !custom && <div className="px-2.5 py-1.5 text-xs text-slate-400">Nothing matches</div>}
            {custom && q.trim() && !hits.some((o) => o.label.toLowerCase() === n) && (
              <button type="button" onClick={() => pick(q.trim())} className="block w-full rounded-lg px-2.5 py-1.5 text-left text-sm text-brand-700 hover:bg-slate-100 dark:hover:bg-ink-800">Use “{q.trim()}”</button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/** Password box with a show/hide eye. */
export function PasswordInput({ value, onChange, placeholder = 'At least 8 characters' }) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <KeyRound className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
      <input className="input pl-9 pr-10" type={show ? 'text' : 'password'} autoComplete="new-password" placeholder={placeholder} value={value || ''} onChange={(e) => onChange(e.target.value)} />
      <button type="button" className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600" title={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
    </div>
  )
}
