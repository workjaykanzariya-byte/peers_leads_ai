// Stands in for Chrome's extension APIs so the real panel.html runs in a normal page, fed with a sample profile.
(() => {
  if (!location.pathname.startsWith('/ext/panel')) return
  const TOKEN = '__TOKEN__'
  const profile = {
    first_name: 'Ananya', last_name: 'Desai', full_name: 'Ananya Desai', headline: 'Business Development Manager at Desai Technologies | Partnerships & Growth',
    job_title: 'Business Development Manager', company: 'Desai Technologies', location: 'Ahmedabad, Gujarat, India', degree: '1st',
    about: 'I help growing companies find the right technology partners.', avatar_url: '/photos/women-44.jpg',
    linkedin_url: 'https://www.linkedin.com/in/ananya-desai-demo/', public_id: 'ananya-desai-demo', company_url: 'https://www.linkedin.com/company/desai-technologies/',
  }
  const contact_info = { emails: ['ananya.desai@desaitechnologies.com'], phones: ['+91 98250 41762'], websites: ['https://www.desaitechnologies.com'], birthday: 'March 14', connected_since: 'Aug 2, 2025' }
  const company = { name: 'Desai Technologies', linkedin_url: profile.company_url, website: 'https://www.desaitechnologies.com', tagline: 'Custom software, cloud and mobile products',
    about: 'Desai Technologies builds custom software, cloud and mobile products for growing businesses across India and the Middle East. 120+ projects delivered since 2009.',
    industry: 'IT Services and IT Consulting', size: '51-200', employees_on_linkedin: 136, specialties: ['Custom software', 'Cloud', 'Mobile apps', 'AI/ML', 'ERP', 'UI/UX'],
    founded: 2009, headquarters: 'Ahmedabad, Gujarat, IN', phone: '+91 79 4012 5566', logo: null }
  const listeners = []
  window.chrome = {
    storage: { local: { get: async () => ({ api: location.origin, token: TOKEN }), set: async () => {} } },
    tabs: {
      query: async () => [{ id: 7, url: profile.linkedin_url, active: true }],
      sendMessage: async (id, m) => {
        await new Promise((r) => setTimeout(r, m.type === 'read-contact-info' ? 1400 : m.type === 'read-company' ? 1200 : 300))
        if (m.type === 'read-profile') return { ok: true, profile }
        if (m.type === 'read-contact-info') return { ok: true, contact_info }
        if (m.type === 'read-company') return { ok: true, company }
        return { ok: false }
      },
    },
    runtime: { onMessage: { addListener: (f) => listeners.push(f) }, sendMessage: async () => {}, getURL: (p) => '/ext/' + p },
  }
})()
