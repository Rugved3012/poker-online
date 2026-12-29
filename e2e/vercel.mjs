// Plays the Vercel version on this computer, with Vercel's awkward sides made worse on purpose:
// connections are spread over two copies of the server and cut after CUT seconds.
//   node e2e/vercel.mjs                 builds and serves it on http://localhost:4300
//   node e2e/vercel.mjs run             the same, then the rehearsal from run.mjs
import { spawn, spawnSync } from 'node:child_process'
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { runnerImport } from 'vite'

const PORT = Number(process.env.PORT ?? 4300)
const CUT = Number(process.env.CUT ?? 40) * 1000
const SITE = 'dist/vercel/site'
const build = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--mode', 'vercel', '--logLevel', 'warn'], { stdio: 'inherit', env: { ...process.env, VITE_RENEW_MS: String(CUT * 0.7) } })
if (build.status) process.exit(1)

const { module: { app } } = await runnerImport('./vercel/app.ts')
const { module: { MemoryStore } } = await runnerImport('./vercel/memory.ts')
const store = new MemoryStore(() => 2 + Math.random() * 12)
store.allow = async () => true
const copies = [app({ store }), app({ store })]
let turn = 0
let cuts = 0
const next = () => copies[turn++ % copies.length]

const { headers } = JSON.parse(readFileSync('vercel.json', 'utf8'))
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' }
const front = createServer((req, res) => {
  const path = decodeURIComponent(req.url.split('?')[0])
  if (path.startsWith('/api/')) return next().emit('request', req, res)
  for (const h of headers) if (new RegExp(`^${h.source}$`).test(path)) for (const { key, value } of h.headers) res.setHeader(key, value)
  let file = join(SITE, normalize(path))
  if (path === '/' || path.startsWith('/t/')) file = join(SITE, 'index.html')
  if (!existsSync(file) || !statSync(file).isFile()) return res.writeHead(404).end('Not found')
  res.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream')
  createReadStream(file).pipe(res)
})
front.on('upgrade', (req, socket, head) => {
  const cut = setTimeout(() => (cuts++, socket.destroy()), CUT)
  socket.on('close', () => clearTimeout(cut))
  next().emit('upgrade', req, socket, head)
})
front.listen(PORT, '127.0.0.1', () => {
  console.log(`The Vercel version runs on http://localhost:${PORT}`)
  if (process.argv[2] !== 'run') return
  const run = spawn(process.execPath, ['e2e/run.mjs'], { stdio: 'inherit', env: { ...process.env, BASE: `http://localhost:${PORT}` } })
  run.on('exit', (code) => {
    console.log(`Connections cut before the page had renewed them: ${cuts}`)
    process.exit(code ?? 0)
  })
})
