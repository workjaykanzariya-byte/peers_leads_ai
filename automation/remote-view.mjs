// Remote view for the LinkedIn sign-in window.
//
// When someone presses "Open sign-in window" from a computer other than the office PC,
// the sign-in browser runs on the office PC without a window, and this tiny server
// (127.0.0.1 only) lets Peers Leads show it inside the website: it serves the latest
// screen picture and passes the person's own clicks and key presses to the page.
// The person types their LinkedIn details themselves; nothing here stores them.
// Only reachable through the Peers Leads API (which checks the user's login) and only
// with the one-time token created for this sign-in.

import http from 'node:http'

const SPECIAL = {
  Backspace: 8, Tab: 9, Enter: 13, Escape: 27, Delete: 46,
  ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Home: 36, End: 35,
}

export async function startRemoteView(page, { port, token, width, height }) {
  const cdp = await page.context().newCDPSession(page)
  let frame = null
  let frameAt = 0
  cdp.on('Page.screencastFrame', async (f) => {
    frame = Buffer.from(f.data, 'base64')
    frameAt = Date.now()
    try { await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }) } catch { /* page closing */ }
  })
  // On a slow machine the live stream can stall: take a plain picture when no fresh one arrived.
  const snapshot = async () => {
    if (Date.now() - frameAt < 1500) return
    try {
      const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 60 })
      frame = Buffer.from(shot.data, 'base64')
      frameAt = Date.now()
    } catch { /* page still loading */ }
  }
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 60, maxWidth: width, maxHeight: height, everyNthFrame: 1 })

  const input = async (e) => {
    const x = Math.max(0, Math.min(width, Number(e.x) || 0))
    const y = Math.max(0, Math.min(height, Number(e.y) || 0))
    if (e.type === 'click') {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
    } else if (e.type === 'wheel') {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: Math.max(-2000, Math.min(2000, Number(e.dy) || 0)) })
    } else if (e.type === 'text' && typeof e.text === 'string') {
      await cdp.send('Input.insertText', { text: e.text.slice(0, 500) })
    } else if (e.type === 'key' && SPECIAL[e.key]) {
      const code = SPECIAL[e.key]
      const base = { key: e.key, code: e.key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code }
      await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base })
      if (e.key === 'Enter') await cdp.send('Input.dispatchKeyEvent', { type: 'char', text: '\r', ...base })
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
    }
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1')
    if (url.searchParams.get('t') !== token) { res.writeHead(403); return res.end() }
    try {
      if (req.method === 'GET' && url.pathname === '/frame') {
        await snapshot()
        if (!frame) { res.writeHead(204); return res.end() }
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' })
        return res.end(frame)
      }
      if (req.method === 'POST' && url.pathname === '/input') {
        let body = ''
        for await (const c of req) { body += c; if (body.length > 10000) break }
        const events = [].concat(JSON.parse(body || '[]')).slice(0, 50)
        for (const e of events) await input(e)
        // Activity log without any typed text (passwords are never written anywhere).
        process.stderr.write(`${new Date().toISOString()} input ${events.map((e) => e.type === 'text' ? `text(${String(e.text || '').length})` : e.type === 'click' ? `click(${e.x},${e.y})` : `${e.type}${e.key ? `(${e.key})` : ''}`).join(' ')}\n`)
        frameAt = 0 // show the result of the click or typing straight away
        res.writeHead(200, { 'Content-Type': 'application/json' })
        return res.end('{"ok":true}')
      }
      res.writeHead(404); res.end()
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: String(err?.message || err) }))
    }
  })
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve) })
  return () => { try { server.close() } catch { /* ignore */ } }
}
