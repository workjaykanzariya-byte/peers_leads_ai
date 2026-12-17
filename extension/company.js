// Peers Leads: reads a company's public LinkedIn "About" details (website, size, industry, HQ, founded, specialties, phone).
// LinkedIn embeds this data in the company page itself; we fetch that page with your own LinkedIn session, nothing else.
// Shared by the Chrome extension and the Peers Leads automation (keep it plain browser JavaScript).
window.__peersLeadsCompany = async function readCompany(companyUrl) {
  const m = (companyUrl || '').match(/linkedin\.com\/company\/([^/?#]+)/)
  if (!m) return { ok: false, error: 'No company page' }
  const key = decodeURIComponent(m[1])
  const res = await fetch(`https://www.linkedin.com/company/${m[1]}/about/`, { credentials: 'include' })
  if (!res.ok) return { ok: false, error: `LinkedIn answered ${res.status}` }
  const html = await res.text()
  const decode = (s) => { const t = document.createElement('textarea'); t.innerHTML = s; return t.value }
  const included = []
  for (const mm of html.matchAll(/<code[^>]*>([\s\S]*?)<\/code>/g)) {
    try { const d = JSON.parse(decode(mm[1]).trim()); if (d && Array.isArray(d.included)) included.push(...d.included) } catch {}
  }
  const byUrn = {}
  for (const o of included) if (o && o.entityUrn) byUrn[o.entityUrn] = Object.assign(byUrn[o.entityUrn] || {}, o)
  const companies = Object.values(byUrn).filter((o) => /organization\.Company$/.test(o.$type || '') || (o.entityUrn || '').startsWith('urn:li:fsd_company:'))
  const c = companies.find((o) => o.universalName === key || (o.entityUrn || '').endsWith(':' + key) || (o.url || '').includes(`/company/${key}/`))
    || companies.filter((o) => o.name && (o.specialities || o.employeeCountRange || o.websiteUrl)).sort((a, b) => Object.keys(b).length - Object.keys(a).length)[0]
  if (!c || !c.name) return { ok: false, error: 'Company details not found on LinkedIn' }
  const industry = (c['*industry'] || []).map((u) => byUrn[u]?.name).filter(Boolean)[0] || null
  const hq = c.headquarter?.address || (c.groupedLocations || []).flatMap((g) => g.locations || []).find((l) => l.headquarter)?.address || null
  const range = c.employeeCountRange
  const logo = c.logoResolutionResult?.vectorImage
  const logoUrl = logo ? (logo.rootUrl || '') + ((logo.artifacts || []).slice(-1)[0]?.fileIdentifyingUrlPathSegment || '') : null
  return {
    ok: true,
    company: {
      name: c.name,
      linkedin_url: c.url || `https://www.linkedin.com/company/${key}/`,
      website: c.websiteUrl || c.callToAction?.url || null,
      tagline: c.tagline || null,
      about: c.description || null,
      industry,
      size: range ? (range.end ? `${range.start}-${range.end}` : `${range.start}+`) : null,
      employees_on_linkedin: c.employeeCount || null,
      specialties: c.specialities || [],
      founded: c.foundedOn?.year || null,
      headquarters: hq ? [hq.city, hq.geographicArea, hq.country].filter(Boolean).join(', ') : null,
      phone: c.phone?.number || null,
      logo: logoUrl && logoUrl.startsWith('http') ? logoUrl : null,
    },
  }
}
