import { useRef, useState } from 'react'
import { Upload, ClipboardPaste, Download, CheckCircle2, AlertTriangle, XCircle, RefreshCw, FileSpreadsheet, ArrowLeft, Info } from 'lucide-react'
import { post, upload } from '../lib/api'
import { Field, Modal, Spinner, cx, useToast } from './ui'

const KIND = {
  new: { label: 'Ready to add', color: 'text-emerald-700 dark:text-emerald-300', bg: 'bg-emerald-50 dark:bg-emerald-900/20', icon: CheckCircle2, help: 'New people. They will be added to Leads.' },
  update: { label: 'Already in Leads', color: 'text-sky-700 dark:text-sky-300', bg: 'bg-sky-50 dark:bg-sky-900/20', icon: RefreshCw, help: 'Not added twice. Their name, email and notes are filled in if empty, and they go in the list.' },
  invalid: { label: 'Not valid', color: 'text-rose-700 dark:text-rose-300', bg: 'bg-rose-50 dark:bg-rose-900/20', icon: XCircle, help: 'Skipped. See the reason for each one, fix the file, and check again.' },
  repeat: { label: 'Repeated in this file', color: 'text-amber-700 dark:text-amber-300', bg: 'bg-amber-50 dark:bg-amber-900/20', icon: AlertTriangle, help: 'The same number is on another row too. It is added only once.' },
}

const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`

/**
 * Add people from a CSV file or pasted numbers, in two steps:
 * 1) check: see how many rows are fine and why the others are not; 2) add only the good rows.
 */
export default function ImportLeads({ open, mode = 'file', lists = [], listId, onClose, onDone }) {
  const [tab, setTab] = useState(mode)
  const [file, setFile] = useState(null)
  const [text, setText] = useState('')
  const [list, setList] = useState(mode === 'paste' ? 'today' : '')
  const [newName, setNewName] = useState('')
  const [res, setRes] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [show, setShow] = useState('problems')
  const [drag, setDrag] = useState(false)
  const pick = useRef(null)
  const toast = useToast()
  if (!open) return null

  const reset = () => { setRes(null); setErr('') }
  const close = () => { setFile(null); setText(''); reset(); onClose() }
  const send = (check, extra = {}) => {
    if (tab === 'file') {
      const fd = new FormData(); fd.append('file', file)
      if (check) fd.append('check', '1')
      Object.entries(extra).forEach(([k, v]) => fd.append(k, v))
      return upload('/contacts/import', fd)
    }
    return post('/contacts/import', { text, ...(check ? { check: true } : {}), ...extra })
  }
  const check = async () => {
    setBusy(true); setErr('')
    try { const r = await send(true); setRes(r); setShow(r.invalid + r.repeat > 0 ? 'problems' : 'all') } catch (e) { setErr(e.message || 'Could not read this.') } finally { setBusy(false) }
  }
  const add = async () => {
    setBusy(true)
    try {
      let id = listId || ''
      if (!listId && list === 'today') id = (await post('/lists', { name: `${tab === 'file' && file ? file.name.replace(/\.csv$/i, '') : 'Pasted'} ${new Date().toLocaleDateString('en-IN')}` })).id
      if (!listId && list === 'new') id = (await post('/lists', { name: newName })).id
      if (!listId && /^\d+$/.test(String(list))) id = list
      const r = await send(false, id ? { list_id: id } : {})
      toast(`${r.added} people added${r.updated ? `, ${r.updated} already in Leads` : ''}${r.skipped ? `, ${r.skipped} skipped` : ''}${id ? ', and put in the list' : ''}`)
      close(); onDone(r)
    } catch (e) { toast(e.message || 'Could not add', 'error') } finally { setBusy(false) }
  }
  // The rows that need fixing, with the reason, so they can be fixed in Excel and imported again.
  const downloadProblems = () => {
    const bad = res.rows.filter((r) => r.status === 'invalid' || r.status === 'repeat')
    const body = ['row,name,phone,problem', ...bad.map((r) => [r.row, r.name, r.phone_raw, r.reason].map(csvCell).join(','))].join('\r\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + body], { type: 'text/csv' }))
    a.download = 'rows-to-fix.csv'; a.click(); URL.revokeObjectURL(a.href)
  }

  const canAdd = res && res.new + res.update > 0 && (listId || list !== 'new' || newName)
  const rows = !res ? [] : show === 'problems' ? res.rows.filter((r) => r.status === 'invalid' || r.status === 'repeat' || r.warning) : show === 'all' ? res.rows : res.rows.filter((r) => r.status === show)

  return (
    <Modal open onClose={close} size="xl" title={res ? 'Check before adding' : 'Add people'}
      subtitle={res ? `${res.total} rows read${tab === 'file' && file ? ` from ${file.name}` : ''}. Only the good rows are added.` : 'From a CSV file (Excel can save one) or by pasting numbers. You see what is valid before anything is added.'}
      footer={res ? (
        <>
          <button className="btn-secondary mr-auto" onClick={reset}><ArrowLeft className="h-4 w-4" />Change and check again</button>
          <button className="btn-secondary" onClick={close}>Cancel</button>
          <button className="btn-primary" disabled={busy || !canAdd} onClick={add}>{busy && <Spinner />}{res.new + res.update ? `Add ${res.new + res.update} people` : 'Nothing to add'}{res.invalid + res.repeat > 0 && res.new + res.update > 0 ? `, skip ${res.invalid + res.repeat}` : ''}</button>
        </>
      ) : (
        <>
          <button className="btn-secondary" onClick={close}>Cancel</button>
          <button className="btn-primary" disabled={busy || (tab === 'file' ? !file : !text.trim())} onClick={check}>{busy && <Spinner />}Check</button>
        </>
      )}>
      {!res ? (
        <div className="space-y-4">
          <div className="flex gap-1.5">
            {[['file', 'CSV file', Upload], ['paste', 'Paste numbers', ClipboardPaste]].map(([k, l, I]) => (
              <button key={k} onClick={() => { setTab(k); setErr('') }} className={cx('flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold', tab === k ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-600 dark:bg-ink-800 dark:text-slate-300')}><I className="h-4 w-4" />{l}</button>
            ))}
          </div>
          {tab === 'file' ? (
            <>
              <div onClick={() => pick.current.click()} onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
                onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) { setFile(f); setErr('') } }}
                className={cx('flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed p-6 text-center', drag ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/20' : 'border-slate-300 hover:border-brand-400 dark:border-ink-700')}>
                <FileSpreadsheet className="h-8 w-8 text-brand-600" />
                {file ? <div className="text-sm"><b>{file.name}</b> <span className="text-slate-500">({Math.max(1, Math.round(file.size / 1024))} KB). Press Check, or click to choose another file.</span></div>
                  : <div className="text-sm"><b>Choose a CSV file</b> or drop it here</div>}
                <input ref={pick} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { setFile(e.target.files[0] || null); setErr(''); e.target.value = '' }} />
              </div>
              <div className="flex flex-wrap items-start gap-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-600 dark:bg-ink-800/50 dark:text-slate-300">
                <div className="min-w-60 flex-1 space-y-1">
                  <div className="font-semibold text-slate-800 dark:text-slate-100">How the file should look</div>
                  <div>The first row has the column names. Only <b>phone</b> is needed. <b>name</b>, <b>email</b> and <b>notes</b> are also read. Any other column (city, business…) is kept with the person.</div>
                  <div>Phone: 10 digits for India (98765 43210), or + and the country code for other countries (+971 50 123 4567).</div>
                  <div>In Excel: File, Save as, choose <b>CSV UTF-8</b>.</div>
                </div>
                <a className="btn-secondary btn-sm" href="/peers-ai-leads-sample.csv" download="peers-ai-leads-sample.csv"><Download className="h-3.5 w-3.5" />Download sample file</a>
              </div>
            </>
          ) : (
            <Field hint="One person per line: a name and a number, or only a number. 10-digit numbers get +91.">
              <textarea className="input min-h-44 font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} placeholder={'Rahul Shah, 98765 43210\nMeena Patel 9123456789\n+971 50 123 4567'} autoFocus />
            </Field>
          )}
          {err && <div className="flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-800 dark:bg-rose-900/20 dark:text-rose-200"><XCircle className="mt-0.5 h-4 w-4 shrink-0" /><div>{err}</div></div>}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {['new', 'update', 'invalid', 'repeat'].map((k) => {
              const K = KIND[k]
              return (
                <button key={k} onClick={() => setShow(k)} title={K.help} className={cx('rounded-xl p-3 text-left', K.bg, show === k && 'ring-2 ring-brand-500')}>
                  <div className={cx('flex items-center gap-1.5 text-2xl font-bold tabular-nums', K.color)}><K.icon className="h-5 w-5" />{res[k]}</div>
                  <div className="text-xs font-medium text-slate-600 dark:text-slate-300">{K.label}</div>
                </button>
              )
            })}
          </div>

          {res.invalid > 0 ? (
            <div className="rounded-xl border border-rose-200 p-3 text-sm dark:border-rose-900">
              <div className="mb-1.5 font-semibold">Why {res.invalid} {res.invalid === 1 ? 'row is' : 'rows are'} not valid</div>
              <ul className="space-y-0.5 text-xs">{Object.entries(res.reasons).map(([why, n]) => <li key={why}><b>{n}</b> × {why}</li>)}</ul>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <button className="btn-secondary btn-sm" onClick={downloadProblems}><Download className="h-3.5 w-3.5" />Download rows to fix</button>
                <span>Fix them in Excel and add that file next. You can add the good rows now.</span>
              </div>
            </div>
          ) : <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-900/20 dark:text-emerald-200"><CheckCircle2 className="h-4 w-4" />Every number is valid.</div>}

          <div>
            <div className="mb-2 flex flex-wrap items-center gap-1.5 text-xs">
              {[['problems', 'Needs a look'], ['all', 'All rows'], ['new', KIND.new.label], ['update', KIND.update.label], ['invalid', KIND.invalid.label], ['repeat', 'Repeated']].map(([k, l]) => (
                <button key={k} onClick={() => setShow(k)} className={cx('rounded-lg px-2.5 py-1 font-semibold', show === k ? 'bg-slate-800 text-white dark:bg-slate-200 dark:text-ink-900' : 'bg-slate-100 text-slate-600 dark:bg-ink-800 dark:text-slate-300')}>{l}</button>
              ))}
            </div>
            <div className="max-h-72 overflow-auto rounded-xl border border-slate-200 dark:border-ink-800">
              {!rows.length ? <div className="p-6 text-center text-sm text-slate-500">{show === 'problems' ? 'Nothing needs a look. All rows are fine.' : 'No rows here.'}</div> : (
                <table className="table text-xs">
                  <thead><tr><th>{tab === 'file' ? 'Row' : 'Line'}</th><th>Name</th><th>Phone as written</th><th>Will be saved as</th><th>Result</th></tr></thead>
                  <tbody>{rows.slice(0, 500).map((r) => {
                    const K = KIND[r.status]
                    return (
                      <tr key={r.row}>
                        <td className="tabular-nums text-slate-500">{r.row}</td>
                        <td>{r.name || <span className="text-slate-400">—</span>}</td>
                        <td className="font-mono">{r.phone_raw || <span className="text-slate-400">empty</span>}</td>
                        <td className="font-mono">{r.phone || '—'}</td>
                        <td className="max-w-80">
                          <span className={cx('font-semibold', K.color)}>{K.label}</span>
                          {r.status === 'update' && r.existing && <span className="text-slate-500"> as {r.existing}</span>}
                          {r.reason && <div className="text-slate-600 dark:text-slate-300">{r.reason}</div>}
                          {r.warning && <div className="text-amber-700 dark:text-amber-300">{r.warning}</div>}
                        </td>
                      </tr>
                    )
                  })}</tbody>
                </table>
              )}
            </div>
            {rows.length > 500 && <p className="mt-1 text-xs text-slate-500">Showing the first 500 of {rows.length}. Download the rows to fix to see them all.</p>}
          </div>

          {!listId ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Put them in a list" hint="A list makes it easy to call this group in a campaign.">
                <select className="input" value={list} onChange={(e) => setList(e.target.value)}>
                  <option value="">Do not put them in a list</option>
                  <option value="today">A new list named after this {tab === 'file' ? 'file' : 'paste'}</option>
                  <option value="new">A new list, with this name…</option>
                  {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </Field>
              {list === 'new' && <Field label="List name"><input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Ahmedabad event, December" autoFocus /></Field>}
            </div>
          ) : <p className="flex items-center gap-1 text-xs text-slate-500"><Info className="h-3.5 w-3.5" />They will be put in this list.</p>}
        </div>
      )}
    </Modal>
  )
}
