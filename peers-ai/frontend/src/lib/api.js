const TOKEN_KEY = 'pl_token'
const WS_KEY = 'pl_workspace'

export const auth = {
  get token() { return localStorage.getItem(TOKEN_KEY) },
  set token(v) { v ? localStorage.setItem(TOKEN_KEY, v) : localStorage.removeItem(TOKEN_KEY) },
  get workspace() { return localStorage.getItem(WS_KEY) },
  set workspace(v) { v ? localStorage.setItem(WS_KEY, v) : localStorage.removeItem(WS_KEY) },
}

export class ApiError extends Error {
  constructor(message, status, errors) { super(message); this.status = status; this.errors = errors }
}

export async function api(path, { method = 'GET', body, raw = false } = {}) {
  const headers = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (auth.token) headers.Authorization = `Bearer ${auth.token}`
  if (auth.workspace) headers['X-Workspace-Id'] = auth.workspace
  const res = await fetch(`/api${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined })
  if (raw) return res
  if (res.status === 401) {
    auth.token = null
    if (!location.pathname.startsWith('/login')) location.href = '/login'
    throw new ApiError('Signed out', 401)
  }
  const text = await res.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = text }
  if (!res.ok) {
    const msg = data?.errors ? Object.values(data.errors).flat()[0] : (data?.message || `Request failed (${res.status})`)
    throw new ApiError(msg, res.status, data?.errors)
  }
  return data
}

export const get = (p) => api(p)
export const post = (p, body = {}) => api(p, { method: 'POST', body })
export const put = (p, body = {}) => api(p, { method: 'PUT', body })
export const del = (p) => api(p, { method: 'DELETE' })

export function qs(params) {
  const s = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '' && v !== false) s.set(k, v) })
  const str = s.toString()
  return str ? `?${str}` : ''
}

export async function download(path, filename) {
  const res = await api(path, { raw: true })
  const blob = await res.blob()
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  URL.revokeObjectURL(a.href)
}

/** Small CSV parser (handles quoted fields). Returns array of objects keyed by header. */
export function parseCsv(text) {
  const rows = []
  let row = [], field = '', q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++ }
      else if (c === '"') q = false
      else field += c
    } else if (c === '"') q = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field); rows.push(row); row = []; field = ''
    } else field += c
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row) }
  const clean = rows.filter((r) => r.some((x) => x.trim() !== ''))
  if (!clean.length) return { headers: [], rows: [] }
  const headers = clean[0].map((h) => h.trim())
  return { headers, rows: clean.slice(1).map((r) => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? '').trim()]))) }
}

// Local calendar day as YYYY-MM-DD (toISOString would give the UTC day, which is a day behind before 5:30 AM in India).
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const fmtDate = (d) => d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
export const fmtDateTime = (d) => d ? new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'
export const timeAgo = (d) => {
  if (!d) return ''
  const s = (Date.now() - new Date(d).getTime()) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}
export const fullName = (c) => c ? `${c.first_name || ''} ${c.last_name || ''}`.trim() || 'Unknown' : 'Unknown'

/** Multipart upload (files). */
export async function upload(path, form) {
  const headers = { Accept: 'application/json' }
  if (auth.token) headers.Authorization = `Bearer ${auth.token}`
  if (auth.workspace) headers['X-Workspace-Id'] = auth.workspace
  const res = await fetch(`/api${path}`, { method: 'POST', headers, body: form })
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new ApiError(data?.errors ? Object.values(data.errors).flat()[0] : (data?.message || `Upload failed (${res.status})`), res.status, data?.errors)
  return data
}
export const fmtDuration = (ms) => {
  if (!ms && ms !== 0) return '—'
  const s = Math.round(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
