import { parseClient, type ServerMsg } from '../shared/protocol'
import { newCode, type Order } from './open'
import { Room, type Conn, type RoomState } from './room'

/**
 * Runs the tables where many copies of the server share the work and none of them lasts, as on Vercel.
 * Two friends at one table may be connected to different copies, so a table lives in a shared store:
 *
 * - Every change is worked out on a copy of the table and saved only if nobody else saved first.
 *   Otherwise it is worked out again from the newer table, and nothing of the first try is ever sent.
 * - Saving and announcing are one step in the store, so every copy hears the news in the same order.
 *   Each copy passes on what is meant for the browsers connected to it.
 *
 * On Cloudflare none of this is needed, because there a table is a single object (see worker.ts).
 */

/** A saved table and how many times it has been saved. */
export interface Saved {
  v: number
  d: string
}

export type Hear = (news: string) => void

export interface Store {
  load(code: string): Promise<Saved | null>
  /**
   * Saves `d` as version `from + 1` and announces `news`, but only when the table is still at version
   * `from`; 0 means it must not exist yet. Returns true, or else what is there now.
   */
  commit(code: string, from: number, d: string, news: string): Promise<true | Saved | null>
  remove(code: string): Promise<void>
  listen(code: string, hear: Hear): Promise<void>
  leave(code: string, hear: Hear): Promise<void>
  /** Counts one try and says whether it is still within the limit for this minute. */
  allow(key: string, limit: number): Promise<boolean>
  /** Called when announcements may have been missed. */
  onGap(again: () => void): void
  /** Connections are kept only while somebody needs them, because a sleeping server cannot look after them. */
  hold(): void
  release(): Promise<void>
}

/** One browser connection, as the network part sees it. */
export interface Wire {
  send(text: string): void
  close(code: number, reason: string): void
}

export interface Link {
  readonly id: string
  readonly code: string
  wire: Wire
  heard: number
  /** The shared table knows this connection. */
  joined: boolean
  over: boolean
  budget: { n: number; at: number }
}

/** A connection as the shared table remembers it, whichever server copy it belongs to. */
interface Entry {
  id: string
  pid: string | null
  /** When its server copy last said it is alive. */
  at: number
}

interface Shelf {
  s: RoomState
  c: Entry[]
}

/** For one connection: a message, or null and the reason it is closed. */
type Out = [id: string, text: string] | [id: string, text: null, code: number, reason: string]

interface News {
  v: number
  wake: number | null
  out: Out[]
}

/** What this server copy keeps for a table that has browsers connected here. */
interface Desk {
  code: string
  links: Map<string, Link>
  saved: Saved | null
  /** Version of the last news that arrived here. */
  seen: number
  hear: Hear
  timer: ReturnType<typeof setTimeout> | null
  beat: ReturnType<typeof setInterval> | null
  queue: Promise<unknown>
  ready: Promise<void>
}

interface Turn {
  room: Room
  now: number
  conn(id: string): Conn | undefined
  add(id: string): Conn
  /** Forgets a connection and returns it one last time. */
  take(id: string): Conn | undefined
  readonly entries: Entry[]
}

const MAX_CONNECTIONS = 40
const BEAT_MS = 25_000
/** The page says "ping" every 20 seconds. After this much silence the connection is dead. */
const SILENT_MS = 100_000
/** A server copy that stops without a word stops reporting its connections. */
const STALE_MS = 80_000
const TRIES = 60

export class Hub {
  private desks = new Map<string, Desk>()

  constructor(
    private store: Store,
    private clock: () => number = Date.now,
  ) {
    store.onGap(() => {
      for (const desk of this.desks.values()) void this.resync(desk)
    })
  }

  /** Tables that have somebody connected here. */
  get size() {
    return this.desks.size
  }

  /** Returns the new table's code and the maker's secret, or null when no free code was found. */
  async open(o: Order): Promise<{ code: string; token: string } | null> {
    for (let i = 0; i < 5; i++) {
      const code = newCode()
      const made = Room.create(code, o.cfg, { name: o.name, avatar: o.avatar }, this.clock(), {}, o.solo)
      const shelf: Shelf = { s: made.state, c: [] }
      const news: News = { v: 1, wake: null, out: [] }
      if ((await this.store.commit(code, 0, JSON.stringify(shelf), JSON.stringify(news))) === true) return { code, token: made.token }
    }
    return null
  }

  /* ---------- Connections ---------- */

  connect(code: string, wire: Wire): Link {
    const now = this.clock()
    const link: Link = { id: crypto.randomUUID(), code, wire, heard: now, joined: false, over: false, budget: { n: 25, at: now } }
    this.desk(code).links.set(link.id, link)
    return link
  }

  async message(link: Link, raw: string): Promise<void> {
    if (link.over) return
    const now = this.clock()
    link.heard = now
    if (raw === 'ping') return link.wire.send('pong')
    // About five messages a second with room for a burst: plenty for a person.
    const b = link.budget
    b.n = Math.min(25, b.n + ((now - b.at) / 1000) * 5) - 1
    b.at = now
    if (b.n < 0) return this.lost(link, 4008, 'too many messages')
    const msg = parseClient(raw)
    if (!msg) return

    const desk = this.desk(link.code)
    let answer: 'full' | 'lost' | 'notfound' | null = null
    const there = await this.change(desk, (t) => {
      answer = null
      if (link.over) return false
      if (t.room.expired(t.now)) {
        answer = 'notfound'
        return false
      }
      this.sweep(t)
      let me = t.conn(link.id)
      if (!me && (link.joined || t.entries.length >= MAX_CONNECTIONS)) {
        answer = link.joined ? 'lost' : 'full'
        return false
      }
      me ??= t.add(link.id)
      t.room.handle(me, msg, t.now)
      return true
    })
    if (link.over) return
    if (!there) answer = 'notfound'
    if (answer === 'notfound' || answer === 'full') return this.refuse(link, answer)
    // The table gave up on this connection while its server slept. The page connects again by itself.
    if (answer === 'lost') return this.lost(link, 4009, 'silent')
    link.joined = true
  }

  /** The connection is gone, or has to go. */
  async lost(link: Link, code = 1000, reason = ''): Promise<void> {
    if (link.over) return
    this.shut(link, code, reason)
    const desk = this.desks.get(link.code)
    if (!desk) return
    // Even when it never joined: a first message may still be on its way through the queue.
    try {
      await this.change(desk, (t) => {
        const c = t.take(link.id)
        if (!c) return false
        t.room.drop(c, t.now)
        return true
      })
    } finally {
      await this.tidy(desk)
    }
  }

  private refuse(link: Link, why: 'notfound' | 'full'): Promise<void> {
    link.wire.send(JSON.stringify({ t: 'gone', why } satisfies ServerMsg))
    return this.lost(link, 4004, why)
  }

  private shut(link: Link, code: number, reason: string): void {
    link.over = true
    this.desks.get(link.code)?.links.delete(link.id)
    link.wire.close(code, reason)
  }

  /* ---------- Tables ---------- */

  private desk(code: string): Desk {
    const known = this.desks.get(code)
    if (known) return known
    this.store.hold()
    const d: Desk = { code, links: new Map(), saved: null, seen: 0, hear: (text) => this.hear(d, text), timer: null, beat: null, queue: Promise.resolve(), ready: Promise.resolve() }
    // Nothing is changed before this copy can hear the news of its own changes.
    d.ready = this.store.listen(code, d.hear)
    d.ready.catch(() => {})
    d.beat = setInterval(() => void this.beat(d), BEAT_MS)
    this.desks.set(code, d)
    return d
  }

  /** The last browser left this copy, so it stops following the table. */
  private async tidy(desk: Desk): Promise<void> {
    if (desk.links.size || this.desks.get(desk.code) !== desk) return
    this.desks.delete(desk.code)
    if (desk.timer) clearTimeout(desk.timer)
    if (desk.beat) clearInterval(desk.beat)
    try {
      await this.store.leave(desk.code, desk.hear)
      // A computer's move may be on its way into the store at this very moment.
      await desk.queue
    } finally {
      await this.store.release()
    }
  }

  /**
   * Changes a table. `job` may run several times, each time on a fresh copy, and returns false when
   * there is nothing to save. Resolves to false when the table does not exist.
   */
  private change(desk: Desk, job: (t: Turn) => boolean): Promise<boolean> {
    const run = desk.queue.then(() => this.work(desk, job))
    desk.queue = run.catch(() => {})
    return run
  }

  private async work(desk: Desk, job: (t: Turn) => boolean): Promise<boolean> {
    await desk.ready
    // What this copy remembers may be old, because other copies change the table too.
    let fresh = !desk.saved
    let saved = desk.saved ?? (await this.store.load(desk.code))
    for (let i = 0; i < TRIES; i++) {
      desk.saved = saved
      if (!saved) return false
      const shelf = JSON.parse(saved.d) as Shelf
      const out: Out[] = []
      const conns: Map<string, Conn> = new Map(shelf.c.map((e) => [e.id, conn(e, out, shelf, () => conns)]))
      const room = new Room(shelf.s, () => [...conns.values()])
      const turn: Turn = {
        room,
        now: this.clock(),
        conn: (id) => conns.get(id),
        add: (id) => {
          const e: Entry = { id, pid: null, at: this.clock() }
          shelf.c.push(e)
          const c = conn(e, out, shelf, () => conns)
          conns.set(id, c)
          return c
        },
        take: (id) => {
          const c = conns.get(id)
          conns.delete(id)
          shelf.c = shelf.c.filter((e) => e.id !== id)
          return c
        },
        get entries() {
          return shelf.c
        },
      }
      const d = job(turn) ? JSON.stringify(shelf) : null
      if (d === null || (d === saved.d && !out.length)) {
        // "Nothing to do" only counts when it was said about the table as it is now.
        if (!fresh) {
          fresh = true
          saved = await this.store.load(desk.code)
          continue
        }
        this.plan(desk, room.wakeAt())
        return true
      }
      const next: Saved = { v: saved.v + 1, d }
      const wake = room.wakeAt()
      const done = await this.store.commit(desk.code, saved.v, d, JSON.stringify({ v: next.v, wake, out } satisfies News))
      if (done === true) {
        desk.saved = next
        this.plan(desk, wake)
        return true
      }
      saved = done
      fresh = true
      // Somebody else was faster. Step aside for a moment so that two copies do not keep colliding.
      if (i > 2) await new Promise((r) => setTimeout(r, Math.random() * 4 * i))
    }
    throw new Error('This table is too busy')
  }

  /** News of a change, made here or elsewhere. */
  private hear(desk: Desk, text: string): void {
    const news = JSON.parse(text) as News
    if (news.v <= desk.seen) return
    const missed = desk.seen > 0 && news.v !== desk.seen + 1
    desk.seen = news.v
    for (const [id, message, code, reason] of news.out) {
      const link = desk.links.get(id)
      if (!link) continue
      if (message !== null) link.wire.send(message)
      else this.shut(link, code!, reason!)
    }
    this.plan(desk, news.wake)
    if (missed) void this.resync(desk)
    if (!desk.links.size) void this.tidy(desk).catch(report)
  }

  /** Some news never arrived, so everybody connected here gets the whole picture again. */
  private async resync(desk: Desk): Promise<void> {
    await this.change(desk, (t) => {
      for (const id of desk.links.keys()) {
        const c = t.conn(id)
        if (c) t.room.sendFull(c, t.now)
      }
      return true
    }).catch(report)
  }

  /* ---------- Time ---------- */

  /** Every copy with somebody at the table keeps the same alarm. The first to act wins, the others find nothing to do. */
  private plan(desk: Desk, wake: number | null): void {
    if (desk.timer) clearTimeout(desk.timer)
    if (wake === null || this.desks.get(desk.code) !== desk) return
    desk.timer = setTimeout(() => void this.tick(desk), Math.min(2 ** 31 - 1, Math.max(5, wake - this.clock())))
  }

  private async tick(desk: Desk): Promise<void> {
    let ended = false
    await this.change(desk, (t) => {
      ended = false
      const wake = t.room.wakeAt()
      if (wake === null || wake > t.now) return false
      if (t.room.expired(t.now)) {
        ended = true
        for (const { id } of [...t.entries]) {
          const c = t.conn(id)!
          c.send({ t: 'gone', why: 'closed' })
          c.close(4004, 'closed')
        }
        return true
      }
      t.room.tick(t.now)
      return true
    }).catch(report)
    if (ended) await this.store.remove(desk.code).catch(report)
  }

  /** Reports the connections of this copy as alive and clears away those nobody reports any more. */
  private async beat(desk: Desk): Promise<void> {
    const now = this.clock()
    for (const link of [...desk.links.values()]) if (now - link.heard > SILENT_MS) void this.lost(link, 4009, 'silent').catch(report)
    const missing: Link[] = []
    await this.change(desk, (t) => {
      missing.length = 0
      for (const link of desk.links.values()) {
        if (!link.joined) continue
        const e = t.entries.find((x) => x.id === link.id)
        if (e) e.at = t.now
        else missing.push(link)
      }
      this.sweep(t)
      return true
    }).catch(report)
    for (const link of missing) void this.lost(link, 4009, 'silent').catch(report)
  }

  private sweep(t: Turn): void {
    for (const e of [...t.entries]) {
      if (t.now - e.at < STALE_MS) continue
      const c = t.take(e.id)
      if (c) t.room.drop(c, t.now)
    }
  }
}

function conn(e: Entry, out: Out[], shelf: Shelf, all: () => Map<string, Conn>): Conn {
  return {
    id: e.id,
    get pid() {
      return e.pid
    },
    setPid: (pid) => void (e.pid = pid),
    send: (m) => void out.push([e.id, JSON.stringify(m)]),
    close: (code, reason) => {
      out.push([e.id, null, code, reason])
      all().delete(e.id)
      shelf.c = shelf.c.filter((x) => x.id !== e.id)
    },
  }
}

const report = (e: unknown) => console.error('table:', e instanceof Error ? e.message : e)
