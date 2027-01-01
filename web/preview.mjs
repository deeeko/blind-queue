import { createServer } from 'vite'
import { readFile } from 'node:fs/promises'
import { resolve, extname } from 'node:path'

// Local review only. Keep the published landing page and app builds independent.
const landing = resolve('../landing').replaceAll('\\','/')
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
}
const routes = /^\/(?:index\.html|terms\.html|privacy\.html|risks\.html|404\.html|notices\.txt|styles\.css|main\.js|fonts\/[\w-]+\.woff2|img\/[\w-]+\.(?:png|svg))$/
const server = await createServer({
  configLoader: 'native',
  server: {host: '127.0.0.1', port: 5180, strictPort: true},
  plugins: [{
    name: 'joined-preview',
    configureServer(vite) {
      vite.watcher.add(landing)
      vite.watcher.on('change', file => {
        if (file.replaceAll('\\','/').startsWith(landing + '/'))
          vite.ws.send({type: 'full-reload', path: '*'})
      })
      vite.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url, 'http://localhost')
        const path = url.pathname === '/' ? '/index.html' : url.pathname
        if (!routes.test(path)) return next()
        try {
          let body = await readFile(landing + path)
          if (path.endsWith('.html')) {
            body = body.toString()
              .replace('</head>', '<script type="module" src="/@vite/client"></script></head>')
              .replace(/<button [^>]*data-wallet[^>]*>Connect wallet<\/button>/,
                '<a class="button secondary" data-dashboard href="/app">Open dashboard</a>')
          } else if (path === '/main.js') {
            body = body.toString().replace('header [data-wallet]', 'header [data-dashboard]')
          }
          res.writeHead(200, {'Content-Type':types[extname(path)], 'Cache-Control':'no-store'})
          res.end(body)
        } catch (error) {
          next(error)
        }
      })
    },
  }],
})
await server.listen()
server.printUrls()