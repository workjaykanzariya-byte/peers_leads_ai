import { useEffect, useState } from 'react'
import { Mail, Plus, Trash2, Pencil, Send, RefreshCw, CheckCircle2, XCircle, Flame, Globe2, Ban } from 'lucide-react'
import { get, post, put, del, fmtDateTime } from '../lib/api'
import { Badge, Confirm, Empty, Field, Loading, Modal, PageHeader, Tabs, Toggle, cx, useAction, useToast } from '../components/ui'
import DncManager from '../components/DncManager'

const PROVIDERS = {
  gmail: { label: 'Gmail / Google Workspace', host: 'smtp.gmail.com', port: 587, enc: 'tls', help: 'Turn on 2-step verification in your Google account, then create an "App password" and paste it below.' },
  outlook: { label: 'Outlook / Microsoft 365', host: 'smtp.office365.com', port: 587, enc: 'tls', help: 'Use your mailbox address and password, or an app password if your admin requires one. SMTP sending must be allowed for the mailbox.' },
  smtp: { label: 'Other (SMTP)', host: '', port: 587, enc: 'tls', help: 'Ask your email host for the SMTP server, port and login.' },
}

function Check({ ok, label, value }) {
  return (
    <div className="flex items-start gap-2 text-sm">
      {ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />}
      <div className="min-w-0"><div className="font-semibold">{label}</div>{value && <div className="truncate font-mono text-[11px] text-slate-500" title={value}>{value}</div>}</div>
    </div>
  )
}

export default function EmailAccounts() {
  const [tab, setTab] = useState('mailboxes')
  const [rows, setRows] = useState(null)
  const [form, setForm] = useState(null)
  const [test, setTest] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const [run, busy] = useAction()
  const toast = useToast()
  const load = async () => setRows(await get('/email-accounts'))
  useEffect(() => { load() }, [])
  const blank = () => ({ email: '', from_name: '', provider: 'gmail', smtp_host: PROVIDERS.gmail.host, smtp_port: 587, smtp_encryption: 'tls', smtp_username: '', smtp_password: '', daily_limit: 30, warmup_enabled: true })
  const save = async () => {
    const body = { ...form, smtp_username: form.smtp_username || form.email }
    if (form.id) await run(() => put(`/email-accounts/${form.id}`, body), 'Mailbox saved')
    else await run(() => post('/email-accounts', body), 'Mailbox added')
    setForm(null); load()
  }
  const domains = Object.values((rows || []).reduce((m, r) => { const d = r.domain_health?.domain || r.email.split('@')[1]; m[d] = m[d] || { ...r.domain_health, domain: d, mailbox: r }; return m }, {}))

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title="Email accounts" subtitle="Mailboxes used by email steps in your sequences. New mailboxes warm up slowly to protect your sender reputation." icon={Mail}
        actions={tab === 'mailboxes' && <button className="btn-primary" onClick={() => setForm(blank())}><Plus className="h-4 w-4" />Add mailbox</button>} />
      <Tabs value={tab} onChange={setTab} className="mb-4" tabs={[{ value: 'mailboxes', label: 'Mailboxes', icon: Mail, count: rows?.length }, { value: 'health', label: 'Domain health', icon: Globe2 }, { value: 'dnc', label: 'Do-not-contact', icon: Ban }]} />

      {tab === 'mailboxes' && (
        <div className="card overflow-x-auto">
          {!rows ? <Loading /> : rows.length === 0 ? <Empty icon={Mail} title="No mailboxes yet" text="Add a Gmail, Outlook or SMTP mailbox to send email steps." action={<button className="btn-primary" onClick={() => setForm(blank())}><Plus className="h-4 w-4" />Add mailbox</button>} /> : (
            <table className="table">
              <thead><tr><th>Mailbox</th><th>Provider</th><th>Sent today</th><th>Warm-up</th><th>Status</th><th className="text-right">Actions</th></tr></thead>
              <tbody>{rows.map((m) => (
                <tr key={m.id}>
                  <td><div className="font-semibold">{m.email}</div><div className="text-xs text-slate-500">{m.from_name || 'No sender name'}</div></td>
                  <td>{PROVIDERS[m.provider]?.label || m.provider}</td>
                  <td className="tabular-nums">{m.sent_today} / {m.today_limit}</td>
                  <td>{m.warmup_enabled ? <Badge color="amber"><Flame className="h-3 w-3" />Warming up · {m.today_limit}/day</Badge> : <Badge color="gray">Off · {m.daily_limit}/day</Badge>}</td>
                  <td><Badge color={m.status === 'active' ? 'green' : 'gray'}>{m.status}</Badge></td>
                  <td className="whitespace-nowrap text-right">
                    <button className="btn-ghost btn-sm" title="Send a test email" onClick={() => setTest({ id: m.id, to: '' })}><Send className="h-4 w-4" /></button>
                    <button className="btn-ghost btn-sm" title="Edit" onClick={() => setForm({ ...m, smtp_password: '' })}><Pencil className="h-4 w-4" /></button>
                    <button className="btn-ghost btn-sm text-red-600" title="Remove" onClick={() => setConfirm(m)}><Trash2 className="h-4 w-4" /></button>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          )}
          <div className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500 dark:border-ink-800">Warm-up starts at 5 emails a day and adds about 2 a day until it reaches the daily limit (around 3 weeks). Leave it on for new mailboxes.</div>
        </div>
      )}

      {tab === 'health' && (
        !rows ? <Loading /> : domains.length === 0 ? <div className="card"><Empty icon={Globe2} title="No domains yet" text="Add a mailbox to check its domain." /></div> : (
          <div className="grid gap-3 md:grid-cols-2">
            {domains.map((d) => (
              <div key={d.domain} className="card p-4">
                <div className="mb-3 flex items-center justify-between"><div className="font-bold">{d.domain}</div><button className="btn-secondary btn-sm" disabled={busy} onClick={async () => { await run(() => post(`/email-accounts/${d.mailbox.id}/health`), 'Checked again'); load() }}><RefreshCw className="h-3.5 w-3.5" />Check again</button></div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Check ok={d.mx} label="MX record" value={d.mx ? 'Receives email' : 'Missing'} />
                  <Check ok={!!d.spf} label="SPF" value={d.spf || 'Missing: add a v=spf1 TXT record'} />
                  <Check ok={!!d.dmarc} label="DMARC" value={d.dmarc || 'Missing: add _dmarc TXT record'} />
                </div>
                <div className="mt-3 text-[11px] text-slate-400">Last checked {d.checked_at ? fmtDateTime(d.checked_at) : 'never'}. DKIM is set up at your email provider and can't be checked from here.</div>
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'dnc' && <DncManager />}

      <Modal open={!!form} onClose={() => setForm(null)} title={form?.id ? 'Edit mailbox' : 'Add mailbox'} footer={<button className="btn-primary" disabled={busy || !form?.email || (!form?.id && !form?.smtp_password)} onClick={save}>Save</button>}>
        {form && <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2">{Object.entries(PROVIDERS).map(([k, p]) => <button key={k} onClick={() => setForm({ ...form, provider: k, smtp_host: p.host || form.smtp_host, smtp_port: p.port, smtp_encryption: p.enc })} className={cx('rounded-xl border p-2.5 text-xs font-semibold', form.provider === k ? 'border-brand-500 bg-brand-50 text-brand-800 dark:bg-ink-800' : 'border-slate-200 dark:border-ink-800')}>{p.label}</button>)}</div>
          <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600 dark:bg-ink-950 dark:text-slate-400">{PROVIDERS[form.provider].help}</p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Email address"><input className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
            <Field label="Sender name"><input className="input" placeholder="Jay from Peers Global" value={form.from_name || ''} onChange={(e) => setForm({ ...form, from_name: e.target.value })} /></Field>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="SMTP server" className="col-span-2"><input className="input" value={form.smtp_host || ''} onChange={(e) => setForm({ ...form, smtp_host: e.target.value })} /></Field>
            <Field label="Port"><input type="number" className="input" value={form.smtp_port || ''} onChange={(e) => setForm({ ...form, smtp_port: Number(e.target.value) })} /></Field>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Username" className="col-span-2"><input className="input" placeholder="Same as email" value={form.smtp_username || ''} onChange={(e) => setForm({ ...form, smtp_username: e.target.value })} /></Field>
            <Field label="Security"><select className="input" value={form.smtp_encryption || 'tls'} onChange={(e) => setForm({ ...form, smtp_encryption: e.target.value })}><option value="tls">TLS</option><option value="ssl">SSL</option><option value="none">None</option></select></Field>
          </div>
          <Field label={form.id ? 'Password (leave empty to keep the saved one)' : 'App password'} hint="Stored encrypted in your own database."><input type="password" autoComplete="new-password" className="input" value={form.smtp_password} onChange={(e) => setForm({ ...form, smtp_password: e.target.value })} /></Field>
          <div className="grid grid-cols-2 items-end gap-3">
            <Field label="Daily limit"><input type="number" min={5} max={200} className="input" value={form.daily_limit} onChange={(e) => setForm({ ...form, daily_limit: Number(e.target.value) })} /></Field>
            <Toggle checked={!!form.warmup_enabled} onChange={(v) => setForm({ ...form, warmup_enabled: v })} label="Warm up slowly" description="Recommended for new mailboxes." />
          </div>
        </div>}
      </Modal>
      <Modal open={!!test} onClose={() => setTest(null)} title="Send a test email" subtitle="This sends one real email from the mailbox, even in Simulation mode, so you can check the login works." size="sm"
        footer={<button className="btn-primary" disabled={busy || !test?.to} onClick={async () => { const r = await run(() => post(`/email-accounts/${test.id}/test`, { to: test.to })); toast(r.ok ? 'Test email sent' : `Failed: ${r.error}`, r.ok ? 'success' : 'error'); if (r.ok) setTest(null); load() }}>Send test</button>}>
        {test && <input className="input" type="email" placeholder="Send to (your own address)" value={test.to} onChange={(e) => setTest({ ...test, to: e.target.value })} />}
      </Modal>
      <Confirm open={!!confirm} danger title={`Remove ${confirm?.email}?`} text="Email steps that use it will stop sending." confirmLabel="Remove" busy={busy} onClose={() => setConfirm(null)} onConfirm={async () => { await run(() => del(`/email-accounts/${confirm.id}`), 'Mailbox removed'); setConfirm(null); load() }} />
    </div>
  )
}
