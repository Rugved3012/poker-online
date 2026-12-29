import { DurableObject } from 'cloudflare:workers'
import { APP_NAME, AVATARS, checkConfig, checkSolo, cleanText, CODE_ALPHABET, CODE_LENGTH, isCode, NAME_MAX, type Avatar, type Solo, type TableConfig } from '../shared/config'
import { secureRandomInt } from '../shared/cards'
import { parseClient, type ServerMsg } from '../shared/protocol'
import { Room, type Conn, type RoomState } from './room'

interface Env {
  ASSETS: Fetcher
  /** Slows down anyone creating tables or guessing codes in bulk. */
  CREATE_LIMIT?: RateLimit
  CONNECT_LIMIT?: RateLimit
}

const MAX_CONNECTIONS = 40
/** The page says "ping" every 20 seconds. After this much silence the connection is dead. */
const SILENT_MS = 100_000

interface Tag {
  id: string
  pid: string | null
  at: number
}

/** One table lives in one of these objects. It is the only place its cards exist. */
export class Table extends DurableObject<Env> {
  private room: Room | null = null
  private saved = ''
  private gone = new WeakSet<WebSocket>()
  private budget = new WeakMap<WebSocket, { n: number; at: number }>()

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    // Answered by the platform without waking this object, so quiet tables cost nothing.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
    const text = ctx.storage.kv.get<string>('room')
    if (text) {
      this.saved = text
      this.room = new Room(JSON.parse(text) as RoomState, () => this.conns())
    }
  }

  private wrap(ws: WebSocket): Conn {
    const tag = ws.deserializeAttachment() as Tag
    return {
      id: tag.id,
      get pid() {
        return (ws.deserializeAttachment() as Tag).pid
      },
      setPid: (pid) => ws.serializeAttachment({ ...(ws.deserializeAttachment() as Tag), pid }),
      send: (m: ServerMsg) => {
        try {
          ws.send(JSON.stringify(m))
        } catch {
          // Already closing; the close event does the rest.
        }
      },
      close: (code, reason) => this.shut(ws, code, reason),
    }
  }

  private conns(): Conn[] {
    return this.ctx
      .getWebSockets()
      .filter((ws) => !this.gone.has(ws) && ws.readyState === WebSocket.OPEN)
      .map((ws) => this.wrap(ws))
  }

  private shut(ws: WebSocket, code: number, reason: string): void {
    this.gone.add(ws)
    try {
      ws.close(code, reason)
    } catch {
      // Nothing left to close.
    }
  }

  /** Writes the table down before anyone can act on the news, and books the next wake-up. */
  private async save(): Promise<void> {
    if (!this.room) return
    const text = JSON.stringify(this.room.s)
    if (text !== this.saved) {
      this.ctx.storage.kv.put('room', text)
      this.saved = text
    }
    const wake = this.room.wakeAt()
    const set = await this.ctx.storage.getAlarm()
    if (wake === null) {
      if (set !== null) await this.ctx.storage.deleteAlarm()
    } else if (set !== wake) await this.ctx.storage.setAlarm(Math.max(wake, Date.now()))
  }

  /** Returns the maker's secret, or null when this code is already in use. */
  async create(code: string, cfg: TableConfig, name: string, avatar: Avatar, solo: Solo | null): Promise<string | null> {
    if (this.room) return null
    const made = Room.create(code, cfg, { name, avatar }, Date.now(), {}, solo)
    this.room = new Room(made.state, () => this.conns())
    await this.save()
    return made.token
  }

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('Expected a WebSocket', { status: 426 })
    const pair = new WebSocketPair()
    const refuse = (why: 'notfound' | 'full') => {
      // Accepted and closed again, because a page cannot read the reason for a refused connection.
      pair[1].accept()
      pair[1].send(JSON.stringify({ t: 'gone', why } satisfies ServerMsg))
      pair[1].close(4004, why)
      return new Response(null, { status: 101, webSocket: pair[0] })
    }
    if (!this.room) return refuse('notfound')
    if (this.ctx.getWebSockets().length >= MAX_CONNECTIONS) return refuse('full')
    this.ctx.acceptWebSocket(pair[1])
    pair[1].serializeAttachment({ id: crypto.randomUUID(), pid: null, at: Date.now() } satisfies Tag)
    return new Response(null, { status: 101, webSocket: pair[0] })
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (!this.room || this.gone.has(ws)) return
    const now = Date.now()
    // About five messages a second with room for a burst: plenty for a person.
    const b = this.budget.get(ws) ?? { n: 25, at: now }
    b.n = Math.min(25, b.n + ((now - b.at) / 1000) * 5) - 1
    b.at = now
    this.budget.set(ws, b)
    if (b.n < 0) {
      const c = this.wrap(ws)
      this.shut(ws, 4008, 'too many messages')
      this.room.drop(c, now)
      return this.save()
    }
    const msg = parseClient(raw)
    if (!msg) return
    this.sweep(now)
    this.room.handle(this.wrap(ws), msg, now)
    await this.save()
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    await this.lost(ws)
    this.shut(ws, code >= 3000 || code === 1000 ? code : 1000, '')
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.lost(ws)
  }

  private async lost(ws: WebSocket): Promise<void> {
    if (!this.room || this.gone.has(ws)) return
    this.gone.add(ws)
    this.room.drop(this.wrap(ws), Date.now())
    await this.save()
  }

  /** Phones that lose signal do not say goodbye. Their silence is noticed here. */
  private sweep(now: number): void {
    for (const ws of this.ctx.getWebSockets()) {
      if (this.gone.has(ws)) continue
      const heard = Math.max(
        (ws.deserializeAttachment() as Tag).at,
        this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0,
      )
      if (now - heard < SILENT_MS) continue
      const c = this.wrap(ws)
      this.shut(ws, 4009, 'silent')
      this.room!.drop(c, now)
    }
  }

  override async alarm(): Promise<void> {
    if (!this.room) return
    const now = Date.now()
    this.sweep(now)
    if (this.room.expired(now)) {
      for (const c of this.conns()) {
        c.send({ t: 'gone', why: 'closed' })
        c.close(4004, 'closed')
      }
      this.room = null
      this.saved = ''
      await this.ctx.storage.deleteAll()
      return
    }
    this.room.tick(now)
    await this.save()
  }
}

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } })

const newCode = () => Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[secureRandomInt(CODE_ALPHABET.length)]).join('')

/** Only pages served from this same address may talk to the tables. */
function sameSite(request: Request): boolean {
  const origin = request.headers.get('origin')
  if (!origin) return false
  try {
    return new URL(origin).host === (request.headers.get('host') ?? new URL(request.url).host)
  } catch {
    return false
  }
}

/** The tables, reached through this Worker's own exports so no extra setup is needed. */
const tables = (ctx: ExecutionContext) => (ctx as unknown as { exports: { Table: DurableObjectNamespace<Table> } }).exports.Table

async function makeTable(request: Request, ns: DurableObjectNamespace<Table>): Promise<Response> {
  const text = await request.text()
  if (text.length > 1024) return json({ error: 'Too long' }, 413)
  let body: Record<string, unknown>
  try {
    body = JSON.parse(text)
  } catch {
    return json({ error: 'Not understood' }, 400)
  }
  const cfg = checkConfig(body?.cfg)
  const name = cleanText(body?.name, NAME_MAX)
  const avatar = body?.avatar as Avatar
  if (!cfg || !name || !AVATARS.includes(avatar)) return json({ error: 'Please check the table settings and your name.' }, 400)
  const solo = body.solo === undefined ? null : checkSolo(body.solo, cfg.seats)
  if (body.solo !== undefined && !solo) return json({ error: 'Please check the number of computer players.' }, 400)
  for (let i = 0; i < 5; i++) {
    const code = newCode()
    const token = await ns.get(ns.idFromName(code)).create(code, cfg, name, avatar, solo)
    if (token) return json({ code, token })
  }
  return json({ error: 'Could not make a table. Please try again.' }, 503)
}

/**
 * Chat apps show a picture for a shared link only when its address is complete, and the site's own
 * address is not known until it is published, so it is filled in here.
 */
async function page(request: Request, env: Env, url: URL): Promise<Response> {
  const res = await env.ASSETS.fetch(request)
  if (!res.headers.get('content-type')?.includes('text/html')) return res
  const code = /^\/t\/([^/]+)\/?$/.exec(url.pathname)?.[1] ?? ''
  const out = new HTMLRewriter().on('meta[property="og:image"]', {
    element: (e) => void e.setAttribute('content', `${url.origin}/art/share.jpg`),
  })
  if (isCode(code))
    out.on('meta[property="og:title"]', {
      element: (e) => void e.setAttribute('content', `${APP_NAME}: join table ${code.slice(0, 3)} ${code.slice(3)}`),
    })
  return out.transform(res)
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url)
    if (!url.pathname.startsWith('/api/')) return page(request, env, url)
    if (!sameSite(request)) return json({ error: 'Not allowed' }, 403)
    const who = request.headers.get('cf-connecting-ip') ?? 'local'
    const slow = () => json({ error: 'Too many tries. Please wait a minute.' }, 429)

    if (url.pathname === '/api/tables' && request.method === 'POST') {
      if (env.CREATE_LIMIT && !(await env.CREATE_LIMIT.limit({ key: who })).success) return slow()
      return makeTable(request, tables(ctx))
    }
    const m = /^\/api\/tables\/([^/]+)\/live$/.exec(url.pathname)
    if (m && request.method === 'GET') {
      if (!isCode(m[1])) return json({ error: 'No such table' }, 404)
      if (env.CONNECT_LIMIT && !(await env.CONNECT_LIMIT.limit({ key: who })).success) return slow()
      const ns = tables(ctx)
      return ns.get(ns.idFromName(m[1])).fetch(request)
    }
    return json({ error: 'Not found' }, 404)
  },
} satisfies ExportedHandler<Env>
