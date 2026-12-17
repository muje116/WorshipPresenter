const http = require('http')
const fs = require('fs')
const path = require('path')

const root = path.resolve(__dirname, '..')
const renderer = process.env.WORSHIP_PREVIEW_DIST ? path.resolve(process.env.WORSHIP_PREVIEW_DIST) : path.join(root, 'dist', 'renderer', 'app')
const port = Number(process.env.PORT || 4173)
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.map': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.pfb': 'application/octet-stream', '.bcmap': 'application/octet-stream', '.ttf': 'font/ttf' }
const server = http.createServer((request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') { response.writeHead(405); response.end('Method not allowed'); return }
  const url = new URL(request.url || '/', 'http://preview')
  let pathname
  try { pathname = decodeURIComponent(url.pathname) } catch { response.writeHead(400); response.end('Bad request'); return }
  let file
  if (pathname === '/' || pathname === '/index.html') file = path.join(renderer, 'index.html')
  else if (pathname === '/browser-output' || pathname === '/browser-output.html') file = path.join(renderer, 'browser-output.html')
  else if (pathname === '/browser-output.js') file = path.join(renderer, 'bundle-browser-output.js')
  else if (pathname === '/browser-output.css') file = path.join(renderer, 'bundle-browser-output.css')
  else if (pathname.startsWith('/assets/bibles/')) file = path.join(root, pathname)
  else if (/^\/pdf-assets\/(?:standard_fonts|cmaps)\/[a-zA-Z0-9_.-]+$/.test(pathname)) file = path.join(renderer, pathname)
  else if (/^\/[a-zA-Z0-9_.-]+$/.test(pathname)) file = path.join(renderer, pathname)
  if (!file || (!file.startsWith(renderer + path.sep) && !file.startsWith(path.join(root, 'assets', 'bibles') + path.sep))) { response.writeHead(404); response.end('Not found'); return }
  fs.stat(file, (error, stat) => {
    if (error || !stat.isFile()) { response.writeHead(404); response.end('Not found'); return }
    response.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' })
    if (request.method === 'HEAD') { response.end(); return }
    fs.createReadStream(file).pipe(response)
  })
})
server.listen(port, '0.0.0.0', () => console.log(`WorshipPresenter browser preview: http://0.0.0.0:${port}`))
