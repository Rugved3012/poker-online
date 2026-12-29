import { PROTOCOL } from '../shared/config'
import type { ClientMsg, ServerMsg } from '../shared/protocol'
import { seatKey } from './prefs'

export type LinkState = 'connecting' | 'open' | 'lost' | 'ended'
export type EndReason = Extract<ServerMsg, { t: 'gone' }>['why']

export interface LinkEvents {
  message(m: ServerMsg): void
  state(s: LinkState, why?: EndReason): void
}

const PING_MS = 20_000
const PONG_WAIT_MS = 7_000

/** Keeps one table connection alive: reconnects by itself, notices dead lines, restores the seat. */
export class TableLink {
  private ws: WebSocket | null = null
  private tries = 0
  private retry = 0
  private beat = 0
  private wait = 0
  private over = false
  private token: string | null
  /** Difference between the server's clock and ours, in milliseconds. */
  skew = 0

  constructor(
    readonly code: string,
    private on: LinkEvents,
    /** The player already said that this window should have the seat. */
    private claim = false,
  ) {
    this.token = seatKey.own(code)
    // Opened again in a new window: use the shared copy, and ask before taking over a live seat.
    this.token ??= seatKey.shared(code)
    addEventListener('online', this.nudge)
    document.addEventListener('visibilitychange', this.nudge)
    this.connect()
  }

  get hasToken() {
    return this.token !== null
  }

  private connect() {
    clearTimeout(this.retry)
    this.on.state(this.tries ? 'lost' : 'connecting')
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws'
    const ws = new WebSocket(`${scheme}://${location.host}/api/tables/${this.code}/live`)
    this.ws = ws
    // Some networks swallow the attempt without an answer.
    this.wait = window.setTimeout(() => ws.readyState !== WebSocket.OPEN && this.lost(ws), 10_000)
    ws.onopen = () => {
      if (this.ws !== ws) return
      clearTimeout(this.wait)
      this.tries = 0
      this.send({ t: 'hello', v: PROTOCOL, ...(this.token ? { token: this.token } : {}), take: this.claim || (this.token !== null && this.token === seatKey.own(this.code)) })
      this.claim = false
      this.on.state('open')
      this.startBeat()
    }
    ws.onmessage = (e) => {
      if (this.ws !== ws) return
      if (e.data === 'pong') {
        clearTimeout(this.wait)
        return
      }
      this.receive(JSON.parse(e.data as string) as ServerMsg)
    }
    ws.onclose = () => this.lost(ws)
  }

  private receive(m: ServerMsg) {
    if (m.t === 'welcome') {
      if (m.token) {
        this.token = m.token
        seatKey.save(this.code, m.token)
      } else if (m.pid && this.token) seatKey.save(this.code, this.token)
    } else if (m.t === 'up') {
      const skew = m.now - Date.now()
      // The quickest message gives the best estimate, because delays only ever make it smaller.
      this.skew = this.skew === 0 || skew > this.skew ? skew : this.skew + (skew - this.skew) * 0.05
    } else if (m.t === 'gone') {
      this.over = true
      if (m.why === 'kicked' || m.why === 'closed' || m.why === 'notfound') seatKey.drop(this.code, this.token)
      if (m.why === 'replaced') sessionStorage.removeItem(`poker.seat.${this.code}`)
      this.on.state('ended', m.why)
    }
    this.on.message(m)
  }

  private lost(ws: WebSocket) {
    if (this.ws !== ws) return
    this.ws = null
    clearInterval(this.beat)
    clearTimeout(this.wait)
    try {
      ws.close()
    } catch {
      // Already closed.
    }
    if (this.over) return
    this.tries++
    this.on.state('lost')
    const pause = Math.min(8000, 400 * 2 ** (this.tries - 1)) * (0.7 + Math.random() * 0.6)
    this.retry = window.setTimeout(() => this.connect(), pause)
  }

  private startBeat() {
    clearInterval(this.beat)
    this.beat = window.setInterval(() => this.ping(), PING_MS)
  }

  private ping() {
    const ws = this.ws
    if (!ws || ws.readyState !== WebSocket.OPEN) return
    ws.send('ping')
    clearTimeout(this.wait)
    this.wait = window.setTimeout(() => this.lost(ws), PONG_WAIT_MS)
  }

  /** The phone woke up or the network came back: check at once instead of waiting. */
  private nudge = () => {
    if (this.over || document.visibilityState === 'hidden') return
    if (this.ws?.readyState === WebSocket.OPEN) this.ping()
    else if (!this.ws) this.connect()
  }

  send(m: ClientMsg): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false
    this.ws.send(JSON.stringify(m))
    return true
  }

  /** Moves the seat from another window to this one. */
  takeOver() {
    if (this.token) this.send({ t: 'hello', v: PROTOCOL, token: this.token, take: true })
  }

  /** Joins as someone else in this window and leaves the other window alone. */
  forget() {
    this.token = null
  }

  close() {
    this.over = true
    removeEventListener('online', this.nudge)
    document.removeEventListener('visibilitychange', this.nudge)
    clearTimeout(this.retry)
    clearTimeout(this.wait)
    clearInterval(this.beat)
    this.ws?.close()
    this.ws = null
  }
}

export async function openTable(body: { name: string; avatar: string; cfg: unknown; solo?: unknown }): Promise<string> {
  let res: Response
  try {
    res = await fetch('/api/tables', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.')
  }
  const data = (await res.json().catch(() => ({}))) as { code?: string; token?: string; error?: string }
  if (!res.ok || !data.code || !data.token) throw new Error(data.error ?? 'Could not open a table. Please try again.')
  seatKey.save(data.code, data.token)
  return data.code
}
