// Serves the built Peers Leads frontend and forwards /api to the demo API (port 8811).
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'
const dist = path.resolve(process.argv[2]), port = 5181
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2' }
http.createServer((req, res) => {
  if (req.url.startsWith('/api')) {
    const p = http.request({ host: '127.0.0.1', port: 8811, path: req.url, method: req.method, headers: { ...req.headers, host: '127.0.0.1:8811' } }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res) })
    p.on('error', (e) => { res.writeHead(502); res.end(String(e)) }); req.pipe(p); return
  }
  const u = decodeURIComponent(req.url.split('?')[0])
  if (u.startsWith('/photos/')) {
    const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.slice(1)), 'photos'); const f = path.join(root, u.slice(8))
    if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end() }
    res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'max-age=86400' }); return fs.createReadStream(f).pipe(res)
  }
  if (u.startsWith('/ext/') || u.startsWith('/showcase')) {
    const root = u.startsWith('/ext/') ? path.resolve('D:/Office Work/Peers Leads/extension') : path.resolve(path.dirname(new URL(import.meta.url).pathname.slice(1)))
    const f = path.join(root, u.startsWith('/ext/') ? u.slice(5) : 'showcase.html')
    if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end() }
    res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); return fs.createReadStream(f).pipe(res)
  }
  let f = path.join(dist, u)
  if (!f.startsWith(dist) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dist, 'index.html')
  res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res)
}).listen(port, '127.0.0.1', () => console.log('demo ui on', port))
