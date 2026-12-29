import type { Award, HandEvent } from '../shared/hand'
import { eventMs, PACE } from '../shared/pace'
import type { LogLine, SeatView, ServerMsg, TableView, You } from '../shared/protocol'
import { TableLink, type EndReason, type LinkState } from './net'
import { buzz, play } from './sound'

/**
 * What is on screen right now. The server sends finished facts ("seat 3 raised, here is the table");
 * the director below turns each one into a short scene and only then settles on the server's picture.
 * If anything goes wrong or falls behind, the next picture from the server puts it right.
 */
export interface Payout {
  id: number
  seat: number
  amount: number
  from: 'pot' | 'bet'
}
export interface Scene {
  link: LinkState
  end: EndReason | null
  /** Name of the player whose seat is open in another window. */
  busy: string | null
  table: TableView | null
  you: You | null
  log: LogLine[]
  /** Hole cards are on the table (they arrive a moment after the blinds). */
  dealt: boolean
  /** Order in which seats get cards while a deal is being animated. */
  dealing: number[] | null
  /** Shared cards that have finished turning over. Names and chances never run ahead of them. */
  seen: number
  /** Bets are sliding into the middle. */
  gathering: boolean
  payouts: Payout[]
  /** The pot being awarded, or the last one awarded, until the next hand. */
  focus: Award | null
  /** Short messages above seats. */
  talk: Record<string, { id: number; text: string }>
  notice: { id: number; text: string } | null
  /** The last decision of the hand has been made and the cards are being turned over. */
  closing: boolean
  /** An action was sent and the answer has not come back yet. */
  sent: boolean
}

type Up = Extract<ServerMsg, { t: 'up' }>
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export class Director {
  scene: Scene = {
    link: 'connecting',
    end: null,
    busy: null,
    table: null,
    you: null,
    log: [],
    dealt: false,
    dealing: null,
    seen: 0,
    gathering: false,
    payouts: [],
    focus: null,
    talk: {},
    notice: null,
    closing: false,
    sent: false,
  }
  readonly link: TableLink
  private listeners = new Set<() => void>()
  private queue: Up[] = []
  private running = false
  private stopped = false
  private hurry: (() => void) | null = null
  private ids = 0
  private lastTurn = ''

  constructor(code: string, claim = false) {
    const events = {
      message: (m: ServerMsg) => this.receive(m),
      state: (link: LinkState, why?: EndReason) => this.set({ link, ...(why ? { end: why } : {}), ...(link !== 'open' ? { sent: false } : {}) }),
    }
    this.link = new TableLink(code, events, claim)
  }

  subscribe = (f: () => void) => {
    this.listeners.add(f)
    return () => this.listeners.delete(f)
  }
  get = () => this.scene
  private set(change: Partial<Scene>) {
    this.scene = { ...this.scene, ...change }
    this.listeners.forEach((f) => f())
  }
  stop() {
    this.stopped = true
    this.link.close()
  }

  private receive(m: ServerMsg) {
    switch (m.t) {
      case 'up':
        if (m.all) {
          // A complete picture makes everything before it old news, also what is moving right now.
          this.queue.length = 0
          this.hurry?.()
        }
        this.queue.push(m)
        void this.run()
        break
      case 'busy':
        this.set({ busy: m.name })
        break
      case 'welcome':
        if (m.pid) this.set({ busy: null })
        break
      case 'oops':
        this.set({ sent: false })
        this.say(m.text)
        break
    }
  }

  say(text: string) {
    const id = ++this.ids
    this.set({ notice: { id, text } })
    setTimeout(() => this.scene.notice?.id === id && this.set({ notice: null }), 4200)
  }

  sending() {
    this.set({ sent: true })
    // If the answer is lost, give the buttons back rather than leaving the player stuck.
    setTimeout(() => this.scene.sent && this.set({ sent: false }), 3500)
  }

  /** Waits, unless the scene is called off in the meantime. */
  private sleep(ms: number) {
    return new Promise<void>((done) => {
      const end = () => {
        clearTimeout(id)
        this.hurry = null
        done()
      }
      const id = setTimeout(end, ms)
      this.hurry = end
    })
  }

  private async run() {
    if (this.running) return
    this.running = true
    while (this.queue.length && !this.stopped) {
      const m = this.queue.shift()!
      const skip = m.all || !this.scene.table || document.visibilityState === 'hidden' || this.queue.length > 4
      if (!skip && m.ev.length) {
        const speed = (this.queue.length > 1 ? 0.45 : 1) * (calm() ? 0.6 : 1)
        try {
          for (const e of m.ev) {
            if (this.queue[0]?.all) break
            await this.show(e, m, speed)
          }
        } catch (err) {
          console.error(err)
        }
      }
      this.settle(m)
    }
    this.running = false
  }

  /** Takes over the server's picture as it is. */
  private settle(m: Up) {
    const old = this.scene
    const talk = { ...old.talk }
    for (const l of m.all ? [] : m.log) {
      if (l.k !== 'chat' || !l.pid) continue
      const id = ++this.ids
      const pid = l.pid
      talk[pid] = { id, text: l.text }
      if (pid !== m.you?.pid) play('say')
      setTimeout(() => {
        if (this.scene.talk[pid]?.id !== id) return
        const next = { ...this.scene.talk }
        delete next[pid]
        this.set({ talk: next })
      }, 5200)
    }
    const h = m.table.hand
    this.set({
      table: m.table,
      you: m.you,
      log: m.all ? m.log : [...old.log, ...m.log].slice(-120),
      talk,
      dealt: !!h,
      seen: h?.board.length ?? 0,
      dealing: null,
      gathering: false,
      closing: false,
      sent: false,
      focus: h?.status === 'done' ? (old.focus ?? h.awards.at(-1) ?? null) : h ? old.focus : null,
      ...(h ? {} : { payouts: [] }),
    })
    const turn = m.you?.legal && h ? `${h.no}.${h.turn}` : ''
    if (turn && turn !== this.lastTurn) {
      play('turn')
      buzz(60)
    }
    this.lastTurn = turn
  }

  private seat(n: number, change: Partial<SeatView>, more: Partial<Scene> = {}) {
    const t = this.scene.table!
    this.set({ table: { ...t, seats: t.seats.map((s) => (s && s.seat === n ? { ...s, ...change } : s)) }, ...more })
  }
  private hand(change: Partial<NonNullable<TableView['hand']>>, more: Partial<Scene> = {}) {
    const t = this.scene.table!
    if (t.hand) this.set({ table: { ...t, hand: { ...t.hand, ...change } }, ...more })
  }

  private async show(e: HandEvent, m: Up, speed: number) {
    const s = this.scene
    const t = s.table!
    const wait = eventMs(e) * speed
    if (!s.closing && (e.e === 'reveal' || e.e === 'muck' || e.e === 'award')) this.set({ closing: true })
    switch (e.e) {
      case 'start': {
        this.set({
          table: {
            ...t,
            nextAt: null,
            hand: {
              no: e.no,
              status: 'betting',
              street: 'preflop',
              board: [],
              button: e.button,
              sbSeat: e.sbSeat,
              bbSeat: e.bbSeat,
              pots: [],
              total: 0,
              toAct: null,
              turn: 0,
              currentBet: 0,
              turnFrom: 0,
              turnEnds: 0,
              bankEnds: 0,
              awards: [],
              showdown: false,
            },
            seats: m.table.seats.map((x) =>
              x ? { ...x, stack: s.table?.seats[x.seat]?.pid === x.pid ? s.table!.seats[x.seat]!.stack : x.stack, bet: 0, said: null, folded: false, allIn: false, cards: null, mucked: false, inHand: e.seats.includes(x.seat) } : null,
            ),
          },
          you: m.you ? { ...m.you, cards: null, legal: null } : null,
          dealt: false,
          seen: 0,
          dealing: null,
          payouts: [],
          focus: null,
        })
        break
      }
      case 'post':
        play('chip')
        this.seat(e.seat, { stack: e.stack, bet: e.bet, allIn: e.allIn, said: e.allIn ? 'allin' : e.kind === 'dead' ? 'post' : e.kind })
        this.hand({ total: (this.scene.table!.hand?.total ?? 0) + e.amount })
        break
      case 'deal':
        for (let i = 0; i < e.seats.length * 2; i++) play('card', i * PACE.dealCard * speed, 0.6)
        this.set({ dealt: true, dealing: e.seats, you: m.you ? { ...m.you, legal: null } : null })
        break
      case 'act': {
        const said = e.kind === 'fold' ? 'fold' : e.allIn ? 'allin' : e.opening ? 'bet' : e.kind
        if (e.kind === 'fold') play('fold')
        else if (e.kind === 'check') play('check')
        else if (e.allIn) {
          play('allin')
          buzz(40)
        } else play(e.add >= t.cfg.bb * 6 ? 'chips' : 'chip')
        this.hand({ toAct: null, total: (t.hand?.total ?? 0) + e.add, currentBet: Math.max(t.hand?.currentBet ?? 0, e.bet) })
        this.seat(e.seat, { stack: e.stack, bet: e.bet, allIn: e.allIn, folded: e.kind === 'fold', said }, { you: this.scene.you ? { ...this.scene.you, legal: null } : null })
        break
      }
      case 'refund':
        play('chip', 0, 0.7)
        this.hand({ total: Math.max(0, (t.hand?.total ?? 0) - e.amount) })
        this.seat(e.seat, { bet: e.bet, allIn: false }, { payouts: [{ id: ++this.ids, seat: e.seat, amount: e.amount, from: 'bet' }] })
        await this.sleep(wait * 0.8)
        this.seat(e.seat, { stack: e.stack }, { payouts: [] })
        await this.sleep(wait * 0.2)
        return
      case 'collect':
        if (t.seats.some((x) => x && x.bet > 0)) {
          play('sweep')
          this.set({ gathering: true })
          await this.sleep(wait * 0.85)
        }
        {
          const now = this.scene.table!
          this.set({
            gathering: false,
            table: {
              ...now,
              hand: now.hand ? { ...now.hand, pots: e.pots, currentBet: 0 } : null,
              seats: now.seats.map((x) => (x ? { ...x, bet: 0, said: x.said === 'fold' || x.said === 'allin' ? x.said : null } : null)),
            },
          })
        }
        await this.sleep(wait * 0.15)
        return
      case 'street':
        e.cards.forEach((_, i) => {
          play('card', i * 110 * speed)
          play('flip', (260 + i * 150) * speed, 0.8)
        })
        this.hand({ street: e.street, board: [...(t.hand?.board ?? []), ...e.cards] })
        await this.sleep(wait)
        this.set({ seen: this.scene.table!.hand?.board.length ?? 0 })
        return
      case 'reveal':
        play('flip')
        this.seat(e.seat, { cards: e.cards, mucked: false })
        if (e.why === 'choice') return
        break
      case 'muck':
        play('fold', 0, 0.7)
        this.seat(e.seat, { mucked: true })
        break
      case 'award': {
        const mine = e.award.winners.some((w) => w.seat === this.scene.you?.seat)
        play(mine ? 'win' : 'sweep')
        if (mine) buzz([50, 60, 90])
        const h = this.scene.table!.hand!
        this.hand(
          { awards: [...h.awards, e.award], pots: h.pots.map((p, i) => (i === e.award.pot || e.award.pots === 1 ? { ...p, amount: 0 } : p)), total: Math.max(0, h.total - e.award.amount) },
          { focus: e.award, payouts: e.award.winners.map((w) => ({ id: ++this.ids, seat: w.seat, amount: w.amount, from: 'pot' as const })) },
        )
        await this.sleep(Math.min(620, wait * 0.4))
        {
          const now = this.scene.table!
          this.set({
            table: { ...now, seats: now.seats.map((x) => (x && e.stacks.some((k) => k.seat === x.seat) ? { ...x, stack: e.stacks.find((k) => k.seat === x.seat)!.stack } : x)) },
          })
        }
        await this.sleep(Math.max(0, wait - Math.min(620, wait * 0.4)))
        this.set({ payouts: [] })
        return
      }
      case 'end':
        this.hand({ status: 'done', toAct: null, pots: [], total: 0 })
        return
    }
    await this.sleep(wait)
  }
}
