// Peers Leads: reads what LinkedIn shows on the profile you have open. Nothing is clicked except "Contact info", and only when you ask.
(() => {
  if (window.__peersLeads) return
  window.__peersLeads = true

  const clean = (t) => (t || '').replace(/\s+/g, ' ').trim()
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const visible = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !el.closest('[inert]') }

  // All roots: the page plus open shadow roots LinkedIn uses for dialogs (#interop-outlet).
  function roots() {
    const out = [document]
    document.querySelectorAll('#interop-outlet, [data-testid="interop-shadowdom"]').forEach((h) => h.shadowRoot && out.push(h.shadowRoot))
    return out
  }

  function publicUrl() {
    const m = location.pathname.match(/^\/in\/([^/]+)/)
    return m ? `https://www.linkedin.com/in/${m[1]}/` : null
  }

  const titleName = () => clean(document.title.split('|')[0].replace(/^\(\d+\)\s*/, ''))

  // The "Contact info" link sits in the person's own top card, so it anchors everything (never sidebars or ads).
  function contactLink() {
    return [...document.querySelectorAll('main a, a#top-card-text-details-contact-info')].find((a) => visible(a) && (/overlay\/contact-info/.test(a.getAttribute('href') || '') || clean(a.textContent) === 'Contact info'))
  }

  function topCard() {
    const link = contactLink()
    if (!link) return { h1: null, card: null, link: null }
    let card = link, h1 = null
    for (let i = 0; i < 15 && card.parentElement; i++) {
      card = card.parentElement
      h1 = [...card.querySelectorAll('h1, h2')].find((h) => visible(h) && clean(h.textContent).length > 1)
      if (h1) break
    }
    return { h1, card, link }
  }

  function sectionText(title) {
    const heads = [...document.querySelectorAll('main h2, main [id] h2, main span[aria-hidden="true"]')].filter((h) => clean(h.textContent) === title)
    for (const h of heads) {
      const sec = h.closest('section')
      if (sec) return sec
    }
    const anchor = document.getElementById(title.toLowerCase())
    return anchor ? anchor.closest('section') : null
  }

  function readProfile() {
    const url = publicUrl()
    if (!url) return { ok: false, error: 'Open a LinkedIn profile (linkedin.com/in/…) first.' }
    const { h1, card } = topCard()
    // LinkedIn is still loading the profile (it swaps pages without reloading): ask the panel to try again.
    if (!h1) return { ok: false, retry: true, error: 'Loading the profile…' }
    const name = clean(h1.textContent)
    const lines = clean(card?.innerText ? card.innerText.replace(/\n/g, '¶') : '').split('¶').map(clean).filter(Boolean)
    const skip = (l) => l === name || /^[·•]?\s*(1st|2nd|3rd\+?)$/i.test(l) || /^(he\/him|she\/her|they\/them)$/i.test(l) || /^[·•]$/.test(l) || /^(Message|Connect|Follow|More|Pending|Open to|Add profile section|Enhance profile|Resources)$/i.test(l) || /^\d+\+? (connections|followers)$/i.test(l) || /mutual connection/i.test(l) || /^contact info$/i.test(l)
    const rest = lines.slice(Math.max(0, lines.indexOf(name) + 1)).filter((l) => !skip(l))
    const headline = rest[0] || ''
    const ciIdx = lines.findIndex((l) => /^contact info$/i.test(l))
    let location = ''
    if (ciIdx > 0) location = clean(lines[ciIdx - 1].replace(/[·•]$/, ''))
    if (/^[·•]?$/.test(location) && ciIdx > 1) location = clean(lines[ciIdx - 2])
    if (location === headline || location === name) location = ''

    // Current company: top-card button, else first Experience entry.
    let company = ''
    const compBtn = card && [...card.querySelectorAll('[aria-label^="Current company"], button[aria-label*="company" i], a[href*="/company/"]')].find(visible)
    if (compBtn) company = clean((compBtn.getAttribute('aria-label') || '').replace(/^Current company:\s*/i, '').replace(/\.\s*Click.*$/i, '')) || clean(compBtn.innerText)
    let jobTitle = ''
    const exp = sectionText('Experience')
    if (exp) {
      const first = exp.querySelector('li')
      const t = clean((first?.innerText || '').replace(/\n/g, '¶')).split('¶').map(clean).filter(Boolean)
      if (t.length) { jobTitle = t[0]; if (!company && t[1]) company = clean(t[1].split('·')[0]) }
    }
    if (!company) { const m = headline.match(/(?:\bat\b|@)\s*([^|,·•]+)/i); if (m) company = clean(m[1]) }
    const about = clean(sectionText('About')?.innerText.replace(/^About\s*/, '').replace(/…\s*see more$/i, '')).slice(0, 2000)
    // The person's own photo is the first profile picture in the page (sidebars come later).
    const img = [...document.querySelectorAll('main img')].find((i) => /profile-displayphoto|profile-framedphoto/.test(i.src) && !i.closest('aside'))
    // Current company page: the first company link in the profile (top card / latest job), not sidebars.
    const compLink = [...document.querySelectorAll('main a[href*="/company/"]')].find((a) => !a.closest('aside') && /\/company\/[^/]+/.test(a.href))
    const companyUrl = compLink ? compLink.href.split('?')[0].replace(/(\/company\/[^/]+).*/, '$1/') : null
    if (compLink && !company) company = clean(compLink.getAttribute('aria-label')?.replace(/^View |\s+page$/g, '') || '') || company
    const degree = (lines.find((l) => /^[·•]?\s*(1st|2nd|3rd\+?)$/i.test(l)) || '').replace(/[·•\s]/g, '')
    const [first_name, ...last] = name.split(' ')
    return {
      ok: true,
      profile: {
        linkedin_url: url, first_name, last_name: last.join(' '), headline, job_title: jobTitle || (/ at | @ /i.test(headline) ? headline.split(/ at | @ /i)[0].trim() : headline.slice(0, 120)),
        company, location, about, avatar_url: img?.src || null, company_url: companyUrl,
        connection_status: degree === '1st' ? 'connected' : undefined,
        degree,
      },
    }
  }

  const isContactDialog = (d) => [...d.querySelectorAll('h1, h2, h3')].some((h) => clean(h.textContent) === 'Contact info')

  function findContactDialog() {
    for (const r of roots()) {
      const d = [...r.querySelectorAll('dialog[open], [role="dialog"]')].find(isContactDialog)
      if (d) return d
    }
    return null
  }

  function parseContactDialog(dlg) {
    const text = (dlg.innerText || '').split('\n').map(clean).filter(Boolean)
    const after = (label) => { const i = text.findIndex((l) => l.toLowerCase() === label); return i >= 0 ? text.slice(i + 1, i + 4) : [] }
    const emails = [...new Set([...dlg.querySelectorAll('a[href^="mailto:"]')].map((a) => a.getAttribute('href').replace('mailto:', '').trim()))]
    if (!emails.length) after('email').forEach((l) => { if (/^\S+@\S+\.\S+$/.test(l)) emails.push(l) })
    const phones = [...new Set([...dlg.querySelectorAll('a[href^="tel:"]')].map((a) => a.getAttribute('href').replace('tel:', '').trim()))]
    if (!phones.length) after('phone').forEach((l) => { if (/^[+\d][\d\s()-]{6,}/.test(l)) phones.push(l.replace(/\s*\((mobile|work|home)\)$/i, '')) })
    const websites = [...new Set([...dlg.querySelectorAll('a[href^="http"]')].map((a) => a.href).filter((h) => !/linkedin\.com|lnkd\.in/.test(h)))]
    return { emails, phones, websites, birthday: after('birthday')[0] || null, connected_since: after('connected since')[0] || null, twitter: websites.find((w) => /twitter\.com|x\.com/.test(w)) || null }
  }

  // If the Contact info pop-up opens (by the button or by you), send what it shows to the side panel straight away.
  let lastSent = ''
  new MutationObserver(() => {
    const d = findContactDialog()
    if (!d || !(d.querySelector('a[href^="mailto:"], a[href^="tel:"]') || /linkedin\.com\/in\//i.test(d.innerText || ''))) return
    const info = parseContactDialog(d)
    const key = publicUrl() + JSON.stringify(info)
    if (key === lastSent) return
    lastSent = key
    chrome.runtime?.sendMessage?.({ type: 'contact-info-seen', url: publicUrl(), info })?.catch?.(() => {})
  }).observe(document.documentElement, { childList: true, subtree: true })

  async function readContactInfo() {
    const startUrl = publicUrl()
    const { link } = topCard()
    if (!link) return { ok: false, error: 'No "Contact info" link on this profile yet. Wait for the page to load and try again.' }
    let dlg = findContactDialog()
    if (!dlg) {
      link.click()
      for (let i = 0; i < 40 && !dlg; i++) { await sleep(250); dlg = findContactDialog() }
    }
    if (!dlg) return { ok: false, error: 'LinkedIn did not open Contact info. Try again.' }
    // Wait until LinkedIn has filled it (it always lists the profile link once loaded).
    for (let i = 0; i < 24; i++) {
      dlg = findContactDialog() || dlg
      if (dlg.querySelector('a[href^="mailto:"], a[href^="tel:"]') || /linkedin\.com\/in\//i.test(dlg.innerText || '')) break
      await sleep(250)
    }
    await sleep(300)
    const info = parseContactDialog(dlg)
    // Close only this overlay, once. Never navigate anywhere else.
    const close = dlg.querySelector('button[aria-label="Dismiss"], button[aria-label="Close"]')
    if (close) close.click()
    await sleep(700)
    if (/\/overlay\/contact-info/.test(location.pathname) && publicUrl() === startUrl) history.back()
    return { ok: true, contact_info: info }
  }

  window.__peersLeadsRead = { readProfile, readContactInfo }

  chrome.runtime?.onMessage?.addListener((msg, _sender, reply) => {
    if (msg?.type === 'read-profile') { reply(readProfile()); return }
    if (msg?.type === 'read-company') { window.__peersLeadsCompany(msg.url).then(reply).catch((e) => reply({ ok: false, error: String(e) })); return true }
    if (msg?.type === 'read-contact-info') { readContactInfo().then(reply).catch((e) => reply({ ok: false, error: String(e) })); return true }
  })
})()
