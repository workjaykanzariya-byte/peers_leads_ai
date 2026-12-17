// Demo-video overlay: captions, chapter cards, highlight ring, fake cursor, zoom. Injected into every page.
(() => {
  if (window.__demo) return
  const css = `
  #dm-layer{position:fixed;inset:0;pointer-events:none;z-index:2147483000;font-family:'Plus Jakarta Sans',system-ui,sans-serif}
  #dm-cap{position:absolute;left:50%;bottom:34px;transform:translate(-50%,30px);opacity:0;transition:all .55s cubic-bezier(.2,.8,.2,1);
    max-width:1100px;min-width:560px;background:rgba(255,255,255,.96);border:1px solid #d5ece8;border-radius:22px;padding:20px 28px 22px 28px;
    box-shadow:0 24px 60px -12px rgba(15,60,55,.35),0 2px 6px rgba(0,0,0,.06);backdrop-filter:blur(10px)}
  #dm-cap.on{transform:translate(-50%,0);opacity:1}
  #dm-cap .chip{display:inline-flex;align-items:center;gap:8px;font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#0f766e;margin-bottom:6px}
  #dm-cap .chip i{width:8px;height:8px;border-radius:9px;background:#14b8a6;box-shadow:0 0 0 4px #ccfbf1}
  #dm-cap h3{margin:0;font-size:27px;line-height:1.25;color:#0f172a;font-weight:700}
  #dm-cap p{margin:6px 0 0;font-size:18px;line-height:1.5;color:#475569}
  #dm-ring{position:absolute;border-radius:14px;opacity:0;transition:all .6s cubic-bezier(.2,.8,.2,1);
    box-shadow:0 0 0 4px #14b8a6,0 0 0 9999px rgba(15,23,42,.38)}
  #dm-ring.on{opacity:1}
  #dm-ring::after{content:'';position:absolute;inset:-4px;border-radius:16px;border:3px solid #5eead4;animation:dmPulse 1.6s infinite}
  @keyframes dmPulse{0%{transform:scale(1);opacity:.9}100%{transform:scale(1.06);opacity:0}}
  #dm-tag{position:absolute;opacity:0;transition:opacity .4s;background:#0f766e;color:#fff;font-size:16px;font-weight:700;padding:8px 14px;border-radius:12px;white-space:nowrap;box-shadow:0 10px 25px -5px rgba(15,118,110,.5)}
  #dm-tag.on{opacity:1}
  #dm-cur{position:absolute;left:960px;top:600px;width:30px;height:30px;transition:left .7s cubic-bezier(.45,.05,.25,1),top .7s cubic-bezier(.45,.05,.25,1),opacity .3s;opacity:0}
  #dm-cur.on{opacity:1}
  .dm-ripple{position:absolute;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;background:rgba(20,184,166,.45);animation:dmRip .6s ease-out forwards}
  @keyframes dmRip{to{transform:scale(4.5);opacity:0}}
  #dm-card{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;opacity:0;transition:opacity .7s;
    background:radial-gradient(1200px 700px at 20% 10%,#ccfbf1 0%,transparent 60%),radial-gradient(900px 600px at 90% 90%,#e0f2fe 0%,transparent 55%),#f8fafc}
  #dm-card.on{opacity:1}
  #dm-card .in{text-align:center;transform:translateY(20px);transition:transform .9s cubic-bezier(.2,.8,.2,1)}
  #dm-card.on .in{transform:none}
  #dm-card .num{font-size:20px;font-weight:800;letter-spacing:.3em;color:#14b8a6}
  #dm-card h1{margin:14px 0 0;font-size:72px;line-height:1.05;color:#0f172a;font-weight:800;letter-spacing:-.02em}
  #dm-card h2{margin:18px auto 0;max-width:1100px;font-size:28px;line-height:1.45;color:#475569;font-weight:500}
  #dm-card .logo{display:inline-flex;align-items:center;gap:14px;margin-bottom:34px;font-size:30px;font-weight:800;color:#0f172a}
  #dm-card .logo b{width:58px;height:58px;border-radius:16px;background:linear-gradient(135deg,#0f766e,#14b8a6);display:grid;place-items:center;color:#fff;font-size:28px}
  #dm-card ul{list-style:none;padding:0;margin:34px auto 0;display:flex;flex-wrap:wrap;gap:12px;justify-content:center;max-width:1200px}
  #dm-card li{background:#fff;border:1px solid #d5ece8;border-radius:999px;padding:10px 20px;font-size:20px;font-weight:600;color:#0f766e}
  #root{transition:transform 1s cubic-bezier(.45,.05,.25,1);transform-origin:0 0}
  .dm-hide{display:none!important}
  `
  const st = document.createElement('style'); st.textContent = css
  const layer = document.createElement('div'); layer.id = 'dm-layer'
  layer.innerHTML = `<div id="dm-ring"></div><div id="dm-tag"></div><div id="dm-cap"><div class="chip"><i></i><span></span></div><h3></h3><p></p></div>
    <div id="dm-card"><div class="in"></div></div>
    <svg id="dm-cur" viewBox="0 0 24 24"><path d="M4 2l16 9.5-7 1.5 4 7.5-3 1.5-4-7.5-5.5 4.5z" fill="#0f172a" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>`
  const mount = () => { if (!document.body) return setTimeout(mount, 20); document.head.appendChild(st); document.body.appendChild(layer) }
  mount()
  const $ = (id) => document.getElementById(id)
  // Hide "simulation"/"sample" labels so the demo reads like the live product.
  const scrub = () => {
    document.querySelectorAll('span,div,a,p').forEach((el) => {
      if (el.closest('#dm-layer') || el.children.length > 3) return
      const t = el.textContent || ''
      if (t.length < 40 && el.children.length <= 1 && /^\s*(Simulation mode[^A-Z]*|Sample profile|Safety settings)\s*$/.test(t)) el.classList.add('dm-hide')
      if (/^\s*Simulation mode(:| is on)/.test(t) && el.children.length <= 3 && t.length < 260) (el.closest('[class*="rounded-xl"]') || el).classList.add('dm-hide')
      if (/^\s*Simulated\s*$/.test(t) && !el.closest('button')) el.textContent = 'Connected'
      if (el.tagName === 'DIV' && /Safe testing\. Nothing is sent/.test(t) && el.closest('button')) el.closest('button').classList.add('dm-hide')
      if (/^\s*simulated\s*$/i.test(t) && el.children.length === 0) el.classList.add('dm-hide')
      if (/^\s*Browser · simulated|^\s*Simulated account/.test(t)) el.classList.add('dm-hide')
    })
  }
  let pend = 0
  const watch = () => { if (!document.documentElement) return setTimeout(watch, 20); new MutationObserver(() => { if (!pend) pend = setTimeout(() => { pend = 0; scrub() }, 30) }).observe(document.documentElement, { childList: true, subtree: true }) }
  watch()
  const rectOf = (sel) => { const e = typeof sel === 'string' ? document.querySelector(sel) : sel; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height } }
  window.__demo = {
    caption(chip, title, text) { const c = $('dm-cap'); c.querySelector('span').textContent = chip || ''; c.querySelector('h3').textContent = title || ''; c.querySelector('p').textContent = text || ''; c.querySelector('p').style.display = text ? '' : 'none'; c.classList.add('on') },
    hideCaption() { $('dm-cap').classList.remove('on') },
    ring(r, pad = 8, tag) {
      const g = $('dm-ring'), t = $('dm-tag')
      if (!r) { g.classList.remove('on'); t.classList.remove('on'); return }
      Object.assign(g.style, { left: r.x - pad + 'px', top: r.y - pad + 'px', width: r.w + pad * 2 + 'px', height: r.h + pad * 2 + 'px' }); g.classList.add('on')
      if (tag) { t.textContent = tag; const below = r.y + r.h + pad + 14 + 40 < innerHeight - 200; Object.assign(t.style, { left: Math.max(16, Math.min(r.x - pad, innerWidth - 520)) + 'px', top: (below ? r.y + r.h + pad + 14 : r.y - pad - 52) + 'px' }); t.classList.add('on') } else t.classList.remove('on')
    },
    rectOf,
    cursor(x, y, show = true) { const c = $('dm-cur'); c.style.left = x + 'px'; c.style.top = y + 'px'; c.classList.toggle('on', show) },
    ripple(x, y) { const d = document.createElement('div'); d.className = 'dm-ripple'; d.style.left = x + 'px'; d.style.top = y + 'px'; layer.appendChild(d); setTimeout(() => d.remove(), 700) },
    card(html) { const c = $('dm-card'); if (html == null) { c.classList.remove('on'); return } c.querySelector('.in').innerHTML = html; c.classList.add('on') },
    zoom(r, s) { const root = document.getElementById('root'); if (!r) { root.style.transform = ''; return } const cx = r.x + r.w / 2, cy = r.y + r.h / 2; const tx = Math.min(0, Math.max(innerWidth - innerWidth * s, innerWidth / 2 - cx * s)), ty = Math.min(0, Math.max(innerHeight - innerHeight * s, innerHeight / 2 - cy * s)); root.style.transform = `translate(${tx}px,${ty}px) scale(${s})` },
    scrub,
  }
})()
