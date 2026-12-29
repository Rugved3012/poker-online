import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { Duplex } from 'node:stream'
import { WebSocketServer, type WebSocket } from 'ws'
import { Hub, type Store } from '../server/hub'
import { ORDER_MAX, readOrder, sameSite } from '../server/open'
import { isCode } from '../shared/config'

const LIVE = /^\/api\/tables\/([^/]+)\/live$/
const CREATES_PER_MINUTE = 20
const CONNECTS_PER_MINUTE = 120

export interface Options {
  /** Where the tables are kept, or null when that has not been set up. */
  store: Store | null
  /** Keeps the server awake until something is finished. */
  linger?: (work: Promise<unknown>) => void
}

/** The game's server for Vercel: opens tables and connects browsers to them. */
export function app({ store, linger = () => {} }: Options): Server {
  const hub = store && new Hub(store)
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 })

  const server = createServer((req, res) => {
    respond(req, res).catch((e: Error) => {
      console.error('request:', e.message)
      if (!res.headersSent) json(res, 503, { error: 'The tables cannot be reached right now. Please try again in a moment.' })
    })
  })

  async function respond(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!sameSite(req.headers.origin, req.headers.host)) return json(res, 403, { error: 'Not allowed' })
    if (path(req) !== '/api/tables' || req.method !== 'POST') return json(res, 404, { error: 'Not found' })
    if (!store || !hub) return json(res, 503, { error: 'This site is still being set up. Please try again later.' })
    store.hold()
    try {
      if (!(await store.allow(`open:${who(req)}`, CREATES_PER_MINUTE))) return json(res, 429, { error: 'Too many tries. Please wait a minute.' })
      const order = readOrder(await body(req))
      if ('error' in order) return json(res, order.status, { error: order.error })
      const made = await hub.open(order)
      return made ? json(res, 200, made) : json(res, 503, { error: 'Could not make a table. Please try again.' })
    } finally {
      await store.release()
    }
  }

  server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const code = LIVE.exec(path(req))?.[1] ?? ''
    if (!hub || !store) return refuse(socket, '503 Service Unavailable')
    if (!sameSite(req.headers.origin, req.headers.host)) return refuse(socket, '403 Forbidden')
    if (!isCode(code)) return refuse(socket, '404 Not Found')
    const broken = () => socket.destroy()
    socket.on('error', broken)
    store.hold()
    store
      .allow(`live:${who(req)}`, CONNECTS_PER_MINUTE)
      .then((ok) => {
        if (!ok) return refuse(socket, '429 Too Many Requests')
        socket.off('error', broken)
        wss.handleUpgrade(req, socket, head, (ws) => join(hub, code, ws))
      })
      .catch((e: Error) => {
        console.error('connect:', e.message)
        refuse(socket, '503 Service Unavailable')
      })
      .finally(() => linger(store.release()))
  })

  function join(hub: Hub, code: string, ws: WebSocket): void {
    const link = hub.connect(code, {
      send: (text) => ws.readyState === ws.OPEN && ws.send(text),
      close: (why, reason) => ws.close(why, reason),
    })
    const failed = (e: Error) => {
      console.error('table:', e.message)
      // The page connects again by itself and is shown where things stand.
      ws.close(1011, 'try again')
    }
    ws.on('message', (data, binary) => {
      if (!binary) hub.message(link, String(data)).catch(failed)
    })
    ws.on('close', () => linger(hub.lost(link).catch((e: Error) => console.error('table:', e.message))))
    ws.on('error', () => ws.terminate())
  }

  return server
}

const path = (req: IncomingMessage) => (req.url ?? '/').split('?')[0]
/** Vercel fills in x-real-ip itself, whatever the visitor sends. */
const who = (req: IncomingMessage) => String(req.headers['x-real-ip'] ?? req.socket.remoteAddress ?? 'unknown')

function json(res: ServerResponse, status: number, data: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
  res.end(JSON.stringify(data))
}

function refuse(socket: Duplex, status: string): void {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`)
}

async function body(req: IncomingMessage): Promise<string> {
  const parts: Buffer[] = []
  let size = 0
  for await (const part of req) {
    size += (part as Buffer).length
    // One more than allowed is enough for the check to say no.
    if (size > ORDER_MAX * 4) return ' '.repeat(ORDER_MAX + 1)
    parts.push(part as Buffer)
  }
  return Buffer.concat(parts).toString('utf8')
}
