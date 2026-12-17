const $ = (id) => document.getElementById(id)
let cfg = { api: 'http://127.0.0.1:8810', token: '' }
let current = { tabId: null, profile: null, contactInfo: null, contact: null }
let enrichOn = false
let company = null

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const msg = (id, text, kind = '') => { const el = $(id); el.textContent = text || ''; el.className = 'msg ' + kind + (id === 'contactMsg' ? ' small' : '') }

async function api(path, opts = {}) {
  const res = await fetch(cfg.api.replace(/\/$/, '') + '/api' + path, {
    ...opts,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.token, ...(opts.headers || {}) },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.message || `Peers Leads answered ${res.status}`)
  return data
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  return tab
}

async function ask(tabId, type, extra = {}) {
  try {
    return await chrome.tabs.sendMessage(tabId, { type, ...extra })
  } catch {
    return { ok: false, error: 'Reload the LinkedIn page once (the extension was just installed).' }
  }
}

function showSetup(show) {
  $('setup').hidden = !show
  $('main').hidden = show
}

async function connect() {
  const s = await chrome.storage.local.get(['api', 'token'])
  cfg.api = s.api || cfg.api
  cfg.token = s.token || ''
  $('api').value = cfg.api
  $('token').value = cfg.token
  if (!cfg.token) { showSetup(true); return false }
  try {
    const me = await api('/extension/me')
    enrichOn = !!me.enrichment?.enabled
    $('who').textContent = me.user.name + (me.enrichment?.enabled ? ' · ' + me.enrichment.provider + ' on' : '')
    $('list').innerHTML = '<option value="">No list</option>' + me.lists.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join('')
    $('campaign').innerHTML = '<option value="">Don\'t add to a campaign</option>' + me.campaigns.map((c) => `<option value="${c.id}">${esc(c.name)} (${c.status})</option>`).join('')
    const last = await chrome.storage.local.get(['lastList', 'lastCampaign'])
    if (last.lastList) $('list').value = last.lastList
    if (last.lastCampaign) $('campaign').value = last.lastCampaign
    showSetup(false)
    return true
  } catch (e) {
    showSetup(true)
    msg('setupMsg', 'Could not reach Peers Leads: ' + e.message + '. Is start.bat running?', 'err')
    return false
  }
}

function row(label, html) { return html ? `<div><dt>${label}</dt><dd>${html}</dd></div>` : '' }
function copyBtn(v) { return ` <button class="copy" data-copy="${esc(v)}">copy</button>` }
const sourceTag = { linkedin: '<span class="tag good">from LinkedIn</span>', guessed: '<span class="tag guess">guessed</span>', apollo: '<span class="tag good">Apollo</span>', hunter: '<span class="tag good">Hunter</span>', lusha: '<span class="tag good">Lusha</span>' }

function renderDetails() {
  const p = current.profile || {}
  const ci = current.contactInfo || {}
  const c = current.contact || {}
  const emails = [...new Set([...(ci.emails || []), ...(c.email ? [c.email] : [])])]
  const phones = [...new Set([...(ci.phones || []), ...(c.phone ? [c.phone] : [])])]
  const emailHtml = emails.map((e) => esc(e) + ((ci.emails || []).includes(e) ? sourceTag.linkedin : sourceTag[c.email_status] || '') + copyBtn(e)).join('<br>')
  const phoneHtml = phones.map((e) => esc(e) + copyBtn(e)).join('<br>')
  const sites = (ci.websites?.length ? ci.websites : (c.website ? [c.website] : [])).map((w) => `<a href="${esc(w)}" target="_blank">${esc(w.replace(/^https?:\/\//, ''))}</a>`).join('<br>')
  $('details').innerHTML =
    row('Email', emailHtml || '<span class="muted">Not found yet</span>') +
    row('Phone', phoneHtml || '<span class="muted">Not found yet</span>') +
    row('Company', esc(c.custom_fields?.company?.name || c.company || p.company)) +
    row('Title', esc(p.job_title || c.job_title)) +
    row('Location', esc(p.location || c.location)) +
    row('Website', sites) +
    row('Birthday', esc(ci.birthday)) +
    row('Connected', esc(ci.connected_since)) +
    row('LinkedIn', `<a href="${esc(p.linkedin_url)}" target="_blank">${esc((p.linkedin_url || '').replace('https://www.', ''))}</a>`)
  document.querySelectorAll('[data-copy]').forEach((b) => b.onclick = () => { navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'copied' })
}

function renderCompany() {
  const co = company
  $('companyBox').hidden = !co
  if (!co) return
  $('coName').textContent = co.name
  $('coTag').textContent = co.tagline || ''
  $('coLogo').src = co.logo || 'icons/icon48.png'
  const site = co.website ? `<a href="${esc(co.website)}" target="_blank">${esc(co.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))}</a>` : ''
  $('coDetails').innerHTML =
    row('Website', site) +
    row('Company phone', co.phone ? esc(co.phone) + copyBtn(co.phone) : '') +
    row('Employees', esc([co.size && co.size + ' employees', co.employees_on_linkedin && co.employees_on_linkedin + ' on LinkedIn'].filter(Boolean).join(' · '))) +
    row('Industry', esc(co.industry)) +
    row('HQ', esc(co.headquarters)) +
    row('Founded', esc(co.founded)) +
    row('About', co.about ? `<div class="clamp" title="Click to expand">${esc(co.about)}</div>` : '') +
    row('Specialties', (co.specialties || []).length ? `<div class="chips">${co.specialties.slice(0, 30).map((x) => `<span>${esc(x)}</span>`).join('')}</div>` : '') +
    row('LinkedIn', `<a href="${esc(co.linkedin_url)}" target="_blank">Company page</a>`)
  document.querySelectorAll('#coDetails [data-copy]').forEach((b) => b.onclick = () => { navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'copied' })
  document.querySelectorAll('#coDetails .clamp').forEach((d) => d.onclick = () => d.classList.toggle('open'))
}

async function loadCompany(tabId, url) {
  company = null; renderCompany(); msg('coMsg', '')
  // Already in Peers Leads with company details: show exactly what the app has saved.
  const saved = current.contact?.custom_fields?.company
  if (saved?.name) { company = saved; renderCompany(); return }
  if (!url) return
  msg('coMsg', 'Reading company details…')
  const r = await ask(tabId, 'read-company', { url })
  if (current.tabId !== tabId) return
  if (r?.ok) { company = r.company; msg('coMsg', '') } else msg('coMsg', '')
  renderCompany()
}

function renderInApp() {
  const c = current.contact
  if (!c) { $('inApp').hidden = true; return }
  const camps = (c.campaign_leads || []).map((l) => `${esc(l.campaign?.name)} (${esc(String(l.status).replace('_', ' '))})`).join(', ')
  $('inApp').innerHTML = `Already in Peers Leads${c.list ? ' · list <b>' + esc(c.list.name) + '</b>' : ''}${camps ? '<br>Campaign: ' + camps : ''}<br><a href="${esc(c.app_url)}" target="_blank">Open in Peers Leads →</a>`
  $('inApp').hidden = false
}

async function refresh() {
  if ($('main').hidden) return
  const tab = await activeTab()
  current = { tabId: tab?.id, profile: null, contactInfo: null, contact: null }
  msg('saveMsg', ''); msg('contactMsg', '')
  if (!tab?.url || !/linkedin\.com\/in\//.test(tab.url)) { $('notProfile').hidden = false; $('profile').hidden = true; return }
  $('notProfile').hidden = true
  let r = await ask(tab.id, 'read-profile')
  for (let i = 0; i < 10 && (r?.retry || (r?.ok && !r.profile.first_name)); i++) {
    $('notProfile').hidden = false; $('notProfile').innerHTML = '<p>Loading the profile…</p>'
    await new Promise((ok) => setTimeout(ok, 1000))
    if ((await activeTab())?.id !== tab.id) return
    r = await ask(tab.id, 'read-profile')
  }
  if (!r?.ok) { $('profile').hidden = true; $('notProfile').hidden = false; $('notProfile').innerHTML = `<p>${esc(r?.error || 'Could not read this page.')}</p>`; return }
  current.profile = r.profile
  $('profile').hidden = false
  $('name').textContent = [r.profile.first_name, r.profile.last_name].join(' ')
  $('headline').textContent = r.profile.headline
  $('meta').textContent = [r.profile.degree, r.profile.location].filter(Boolean).join(' · ')
  $('avatar').src = r.profile.avatar_url || 'icons/icon128.png'
  try { current.contact = (await api('/extension/lookup?url=' + encodeURIComponent(r.profile.linkedin_url))).contact } catch {}
  const saved = current.contact?.custom_fields?.linkedin_contact_info
  if (saved) current.contactInfo = saved
  renderInApp(); renderDetails()
  loadCompany(tab.id, r.profile.company_url)
}

const slugOf = (u) => ((u || '').match(/linkedin\.com\/in\/([^/?#]+)/) || [])[1] || null

function showContactInfo(info, how) {
  current.contactInfo = info
  renderDetails()
  const n = (info.emails?.length || 0) + (info.phones?.length || 0)
  msg('contactMsg', n ? `${how}. Use copy, or Save to Peers Leads to keep it.` : 'LinkedIn shows no email or phone for this person.' + (enrichOn ? '' : ' Add a Lusha, Apollo or Hunter key in Peers Leads → Chrome extension to look them up.'), n ? 'ok' : '')
  return n
}

$('getContact').onclick = async () => {
  if (!current.profile) return
  $('getContact').disabled = true
  msg('contactMsg', 'Reading Contact info on LinkedIn…')
  const r = await ask(current.tabId, 'read-contact-info')
  let n = 0
  if (r?.ok) n = showContactInfo(r.contact_info, 'Read from LinkedIn')
  else if (!current.contactInfo) msg('contactMsg', r?.error || 'Could not read Contact info', 'err')
  // Optional lookup service (Lusha / Apollo / Hunter). Nothing is saved until you press Save.
  if (enrichOn && (!current.contactInfo?.phones?.length || !current.contactInfo?.emails?.length)) {
    msg('contactMsg', 'Looking up email and phone…')
    try {
      const e = await api('/extension/enrich', { method: 'POST', body: JSON.stringify({ profile: current.profile }) })
      const ci = current.contactInfo || { emails: [], phones: [], websites: [] }
      if (e.email && !ci.emails.includes(e.email)) ci.emails = [...ci.emails, e.email]
      if (e.phone && !ci.phones.includes(e.phone)) ci.phones = [...ci.phones, e.phone]
      current.lookupSource = e.source
      showContactInfo(ci, e.source ? `Found with ${e.source}` : 'Read from LinkedIn')
      if (!e.source && e.note) msg('contactMsg', e.note, n ? 'ok' : 'err')
    } catch (err) { msg('contactMsg', err.message, 'err') }
  }
  $('getContact').disabled = false
}

$('save').onclick = async () => {
  if (!current.profile) return
  $('save').disabled = true
  msg('saveMsg', 'Saving…')
  if (!current.contactInfo) {
    const r = await ask(current.tabId, 'read-contact-info')
    if (r?.ok) current.contactInfo = r.contact_info
  }
  try {
    const list_id = $('list').value || null, campaign_id = $('campaign').value || null
    chrome.storage.local.set({ lastList: list_id || '', lastCampaign: campaign_id || '' })
    const r = await api('/extension/save', { method: 'POST', body: JSON.stringify({ profile: current.profile, contact_info: current.contactInfo, company, list_id, campaign_id }) })
    current.contact = r.contact
    const e = r.enrichment || {}
    const how = e.source === 'linkedin' ? 'Email from LinkedIn.' : e.source === 'guessed' ? 'Work email guessed from name + company (check before using).' : e.source ? `Email from ${e.source}.` : (e.note || 'No email found.')
    msg('saveMsg', 'Saved to Peers Leads' + (campaign_id ? ' and added to the campaign' : '') + '. ' + how, 'ok')
    renderInApp(); renderDetails()
  } catch (err) {
    msg('saveMsg', err.message, 'err')
  }
  $('save').disabled = false
}

$('saveSetup').onclick = async () => {
  await chrome.storage.local.set({ api: $('api').value.trim() || 'http://127.0.0.1:8810', token: $('token').value.trim() })
  msg('setupMsg', 'Connecting…')
  if (await connect()) { msg('setupMsg', ''); refresh() }
}
$('gear').onclick = () => showSetup($('setup').hidden)

chrome.runtime.onMessage.addListener((m) => {
  if (m.type === 'contact-info-seen') {
    // The Contact info pop-up was open on the profile shown here: show its details right away.
    if (current.profile && slugOf(m.url) === slugOf(current.profile.linkedin_url)) showContactInfo(m.info, 'Read from LinkedIn')
    return
  }
  if (m.type === 'tab-changed') {
    setTimeout(async () => {
      const tab = await activeTab()
      // Opening "Contact info" changes the address but not the person: keep what is shown.
      if (current.profile && tab?.id === current.tabId && slugOf(tab.url) === slugOf(current.profile.linkedin_url)) return
      refresh()
    }, 1200)
  }
})
connect().then((ok) => ok && refresh())
