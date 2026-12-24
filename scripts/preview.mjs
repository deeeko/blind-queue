// Shows the landing page at http://localhost:4173 and refreshes the browser when a file changes.
// Run: node scripts/preview.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../landing');
const port = Number(process.env.PORT) || 4173;
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const reload = '<script>new EventSource("/__changes").onmessage=()=>location.reload()</script>';
const open = new Set();

let wait;
fs.watch(root, { recursive: true }, () => {
  clearTimeout(wait);
  wait = setTimeout(() => open.forEach((res) => res.write('data: changed\n\n')), 250);
});

http.createServer((req, res) => {
  let name;
  try { name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { res.writeHead(400).end(); return; }
  if (name === '/__changes') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
    res.write('retry: 1000\n\n');
    open.add(res);
    req.on('close', () => open.delete(res));
    return;
  }
  try {
    send(name, res);
  } catch {
    // The file is being saved right now. The browser asks again after the next change.
    if (!res.headersSent) res.writeHead(503, { 'Retry-After': '1' });
    res.end();
  }
}).listen(port, '127.0.0.1', () => console.log(`Landing page: http://localhost:${port}`));

function send(name, res) {
  let file = path.join(root, name.endsWith('/') ? name + 'index.html' : name);
  let status = 200;
  const inside = file.startsWith(root + path.sep);
  if (!inside || !fs.existsSync(file) || !fs.statSync(file).isFile()) { file = path.join(root, '404.html'); status = 404; }
  if (!fs.existsSync(file)) { res.writeHead(404).end('Not found'); return; }
  let body = fs.readFileSync(file);
  if (file.endsWith('.html')) body = body.toString().replace('</body>', reload + '</body>');
  res.writeHead(status, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  res.end(body);
}
