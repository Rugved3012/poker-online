import { cloudflare } from '@cloudflare/vite-plugin'
import react from '@vitejs/plugin-react'
import type { Connect, Plugin } from 'vite'
import { defineConfig } from 'vite'

/**
 * When friends join over the home network they must only reach the game. The local Cloudflare tools
 * under /cdn-cgi/ can show stored data, cards included, so nobody but this computer may open them.
 */
const gameOnly: Connect.NextHandleFunction = (req, res, next) => {
  const from = req.socket.remoteAddress ?? ''
  const here = from === '127.0.0.1' || from === '::1' || from === '::ffff:127.0.0.1'
  if (!here && /^\/+(cdn-cgi|__)/i.test(decodeURI(req.url ?? '/'))) {
    res.statusCode = 403
    res.end('Not available')
    return
  }
  next()
}
const lanGuard = (): Plugin => ({
  name: 'lan-guard',
  configureServer: (s) => void s.middlewares.use(gameOnly),
  configurePreviewServer: (s) => void s.middlewares.use(gameOnly),
})

export default defineConfig({
  plugins: [lanGuard(), react(), cloudflare()],
  build: { target: 'es2022' },
})
