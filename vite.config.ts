import { cloudflare } from '@cloudflare/vite-plugin'
import react from '@vitejs/plugin-react'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Duplex } from 'node:stream'
import type { Plugin } from 'vite'
import { defineConfig } from 'vite'
import { APP_NAME } from './shared/config.ts'

/**
 * When friends join over the home network they must only reach the game. The local Cloudflare tools
 * under /cdn-cgi/ can show stored data, cards included, so nobody but this computer may open them.
 * This stands in front of the whole server, because upgrade requests never pass through middleware.
 * The published site has no such tools; this matters only for `npm run play` and `npm run dev`.
 */
function guard(server: { emit: (event: string, ...args: never[]) => boolean } | null, live: RegExp) {
  if (!server) return
  const emit = server.emit.bind(server) as (event: string, ...args: unknown[]) => boolean
  server.emit = ((event: string, ...args: unknown[]) => {
    if (event === 'request' || event === 'upgrade') {
      const req = args[0] as IncomingMessage
      const from = req.socket.remoteAddress ?? ''
      const here = from === '127.0.0.1' || from === '::1' || from === '::ffff:127.0.0.1'
      const url = req.url ?? '/'
      if (!here && (hidden(url) || (event === 'upgrade' && !live.test(url)))) {
        if (event === 'upgrade') (args[1] as Duplex).end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
        else {
          const res = args[1] as ServerResponse
          res.statusCode = 403
          res.end('Not available')
        }
        return true
      }
    }
    return emit(event, ...args)
  }) as never
}
/** Looks for the names anywhere in the address, however it is disguised: encoded, doubled or dotted. */
export function hidden(address: string): boolean {
  let plain = address
  for (let i = 0; i < 5; i++) {
    try {
      const next = decodeURIComponent(plain)
      if (next === plain) break
      plain = next
    } catch {
      return true
    }
  }
  return /cdn-cgi|[\\/]__|\\/i.test(plain)
}
const LIVE = /^\/api\/tables\/[A-Z0-9]+\/live$/
const lanGuard = (): Plugin => ({
  name: 'lan-guard',
  // While developing, the page itself also needs its reload connection.
  configureServer: (s) => guard(s.httpServer, /^\/(\?token=.*)?$|^\/api\/tables\/[A-Z0-9]+\/live$/),
  configurePreviewServer: (s) => guard(s.httpServer, LIVE),
})

/**
 * Puts the name from shared/config.ts into the page, so it is written down in one place only. Chat apps
 * show a picture for a shared link only when its address is complete, and Vercel says what that is.
 */
const site = process.env.VERCEL_PROJECT_PRODUCTION_URL
const named = (): Plugin => ({
  name: 'named',
  transformIndexHtml: (html) => {
    const page = html.replaceAll('%APP_NAME%', APP_NAME)
    return site ? page.replace('content="/art/share.jpg"', `content="https://${site}/art/share.jpg"`) : page
  },
})

// `--mode vercel` builds only the pages, without the Cloudflare server. Vercel's own server is in vercel/.
export default defineConfig(({ mode }) => ({
  plugins: [lanGuard(), named(), react(), ...(mode === 'vercel' ? [] : [cloudflare()])],
  ...(mode === 'vercel' ? { build: { outDir: 'dist/vercel/site' } } : {}),
  // For browsers only: phones up to about three years old. The server part sets its own.
  environments: {
    client: { build: { target: ['es2022', 'safari16', 'chrome111', 'firefox115'], cssTarget: ['safari16', 'chrome111', 'firefox115'] } },
  },
}))
