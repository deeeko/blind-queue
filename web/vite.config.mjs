import { defineConfig } from 'vite'
import { readFileSync, cpSync } from 'node:fs'
import { resolve } from 'node:path'
import { checkEncryption } from '../scripts/site.mjs'

// Build the dashboard illustration from the same local artwork as the landing page.
const landing = readFileSync('../landing/index.html', 'utf8')
const logo = landing.match(/<symbol id="mark"[\s\S]*?<\/symbol>/)?.[0]
const vaults = landing.match(/<svg viewBox="0 0 830 790"[\s\S]*?<\/svg>/)?.[0]
const tokens = readFileSync('../landing/styles.css', 'utf8').match(
  /:root\s*\{[^}]*\}/,
)?.[0]
if (!logo || !vaults || !tokens)
  throw Error('Check the landing page artwork and design tokens')
const art = vaults.replace(
  '<defs>',
  `<defs>${logo}<style>
  ${tokens}
  ellipse[cx="345"] { opacity:.25 }
  @media (prefers-reduced-motion: no-preference) {
    .stack { animation: rise .85s ease-out both }
    @keyframes rise { from { transform: translateY(205px) } }
  }
</style>`,
)

export default defineConfig(({ mode }) => ({
  define: {
    'import.meta.env.VITE_WALLETCONNECT_PROJECT_ID': JSON.stringify(''),
  },
  envDir: false,
  // Encryption runs in a module worker that loads its engine only when needed.
  worker: {
    format: 'es',
    // Stops every build that lost the encryption setup, also when the host builds the site itself.
    plugins: () => [{
      name: 'encryption-setup',
      generateBundle(_, files) {
        for (const file of Object.values(files)) if (file.type === 'chunk') checkEncryption(file.code)
      },
    }],
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (/\/node_modules\/(viem|ox|abitype|@noble)\//.test(id)) return 'worker-chain'
        },
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (/\/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react-runtime'
        },
      },
    },
  },
  server: {
    fs: {
      allow: [
        '.',
        '../landing/img',
        '../landing/fonts',
        resolve('../contracts/results/worked-example.json'),
      ],
    },
  },
  plugins: [
    {
      name: 'vault-art',
      enforce: 'pre',
      transformIndexHtml: {
        order: 'pre',
        handler: html => mode === 'simulation' ? html : html.replace('/src/main.tsx', '/src/screens/TestnetDashboard.tsx'),
      },
      writeBundle({ dir }) {
        for (const file of [
          'terms.html',
          'risks.html',
          'privacy.html',
          '404.html',
          'notices.txt',
          'index.html',
          'styles.css',
          'main.js',
          'fonts/rethink-sans.woff2',
          'fonts/OFL.txt',
          'img/mark.svg',
          'img/share.png',
          'img/rail.svg',
          'img/touch-icon.png',
        ]) {
          cpSync(resolve('../landing', file), resolve(dir, 'home', file), {
            recursive: true,
          })
        }
        // Publish only this directory. Keep the landing page at the root.
        const site = resolve(dir, 'site')
        cpSync(resolve(dir, 'home'), site, { recursive: true })
        cpSync(resolve(dir, 'assets'), resolve(site, 'assets'), { recursive: true })
        cpSync(resolve(dir, 'index.html'), resolve(site, 'dashboard.html'))
      },
      configurePreviewServer(server) {
        server.middlewares.use((req, res, next) => {
          const url = new URL(req.url, 'http://localhost')
          if (
            /^\/(?:index\.html|terms\.html|privacy\.html|risks\.html|404\.html|notices\.txt|styles\.css|main\.js|fonts\/[^/]+|img\/[^/]+)?$/.test(
              url.pathname,
            )
          ) {
            req.url =
              '/home' +
              (url.pathname === '/' ? '/index.html' : url.pathname) +
              url.search
          }
          next()
        })
      },
      resolveId(id) {
        if (id === 'virtual:vaults') return '\0vaults'
        // Local rehearsal only: the same screens with a stand-in for the encryption service.
        if (mode === 'rehearsal' && id === './cipher') return resolve('tests/rehearsal/cipher.ts')
        // Checks the read-only screens, whatever vault is recorded.
        if (mode === 'closed' && id === '../deployment.json') return '\0closed'
        if (mode === 'rehearsal' && id === '../deployment.json') return resolve('tests/rehearsal/deployment.json')
        if (mode === 'rehearsal' && id === '../demo-lock.json') return resolve('tests/rehearsal/demo-lock.json')
        if (mode === 'rehearsal' && id === '../lock-proof.json') return resolve('tests/rehearsal/lock-proof.json')
      },
      load(id) {
        if (id === '\0closed') return 'export default null'
        if (id === '\0vaults')
          return (
            'export default ' +
            JSON.stringify('data:image/svg+xml,' + encodeURIComponent(art))
          )
      },
    },
  ],
}))
