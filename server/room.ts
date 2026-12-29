import { secureRandomInt, type RandomInt } from '../shared/cards'
import {
  AVATARS,
  BANK_MAX_MS,
  BANK_PER_HAND_MS,
  BANK_START_MS,
  CHAT_MAX,
  cleanText,
  NAME_MAX,
  PROTOCOL,
  type Avatar,
  type Level,
  type Solo,
  type TableConfig,
} from '../shared/config'
import {
  applyAction,
  IllegalAction,
  leaveHand,
  legalFor,
  playerAt,
  showCards,
  startHand,
  stepRunout,
  type Action,
  type HandEvent,
  type HandState,
} from '../shared/hand'
import { eventsMs, PACE } from '../shared/pace'
import { between, planDeal, type LastPositions } from '../shared/position'
import { buildPots } from '../shared/pots'
import type {
  ClientMsg,
  HandView,
  LogLine,
  ScoreLine,
  SeatView,
  ServerMsg,
  TableView,
  You,
} from '../shared/protocol'
import { chooseAction, thinkingMs } from './bot'

/**
 * One poker table. The room is the only authority: it owns the deck, checks every action and
 * decides who sees what. It knows nothing about the network or the clock; the host passes both in,
 * which is why the same code runs in tests and in production.
 */

export interface Conn {
  id: string
  /** Player this connection speaks for, or null for someone who is only watching. */
  pid: string | null
  setPid(pid: string | null): void
  send(msg: ServerMsg): void
  close(code: number, reason: string): void
}

export interface Player {
  pid: string
  /** Secret that proves who a returning player is. Never sent to anyone else. */
  token: string
  name: string
  avatar: Avatar
  bot: boolean
  seat: number | null
  /** Chips outside the current hand. While a hand is running the hand holds the live number. */
  stack: number
  /** Everything ever bought at this table. */
  bought: number
  out: boolean
  owesBB: boolean
  owesSB: boolean
  payNow: boolean
  /** Asked for chips during a hand; they arrive when it ends. */
  adding: boolean
  leaving: boolean
  /** Turns in a row that ran out of time. */
  misses: number
  bank: number
  /** When the last connection dropped, or null while connected. */
  offAt: number | null
  lastSaid: number
  hands: number
  won: number
  biggest: number
}

export interface RoomState {
  v: 1
  code: string
  cfg: TableConfig
  nextCfg: TableConfig | null
  host: string
  started: boolean
  paused: boolean
  locked: boolean
  /** Missing in tables saved by an older version. */
  solo?: boolean
  level?: Level
  players: Player[]
  nextPid: number
  handNo: number
  last: (LastPositions & { bbPid: string }) | null
  hand: HandState | null
  /** Who sat where when the hand began, so a leaver's cards are not mixed up with a newcomer. */
  handPids: Record<number, string>
  settled: boolean
  turn: { no: number; from: number; ends: number } | null
  botAt: number | null
  stepAt: number | null
  nextAt: number | null
  emptyAt: number | null
  log: LogLine[]
  logId: number
}

export interface Deps {
  rnd?: RandomInt
  newToken?: () => string
}

/** A disconnected player keeps the seat this long. The chips are kept for as long as the table. */
export const SEAT_HOLD_MS = 10 * 60_000
const HOST_HANDOVER_MS = 90_000
/** A table nobody is connected to is deleted after this long. */
export const TABLE_EXPIRY_MS = 24 * 3600_000
const AWAY_ACT_MS = 700
const FIRST_DEAL_MS = 1200
/** Long enough to see who took the pot. */
const SKIP_DEAL_MS = 900
const LOG_KEEP = 80
const MAX_PLAYERS = 60

const randomToken = () => {
  const b = crypto.getRandomValues(new Uint8Array(16))
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
}

export class Oops extends Error {}

const n = (x: number) => x.toLocaleString('en-US')

export class Room {
  s: RoomState
  private conns: () => Conn[]
  private rnd: RandomInt
  private newToken: () => string
  private ev: HandEvent[] = []
  private fresh: LogLine[] = []
  private dirty = false

  constructor(state: RoomState, conns: () => Conn[], deps: Deps = {}) {
    this.s = state
    this.conns = conns
    this.rnd = deps.rnd ?? secureRandomInt
    this.newToken = deps.newToken ?? randomToken
  }

  static create(
    code: string,
    cfg: TableConfig,
    host: { name: string; avatar: Avatar },
    now: number,
    deps: Deps = {},
    solo: Solo | null = null,
  ): { state: RoomState; pid: string; token: string } {
    const state: RoomState = {
      v: 1,
      code,
      cfg,
      nextCfg: null,
      host: '',
      started: false,
      paused: false,
      locked: false,
      players: [],
      nextPid: 1,
      handNo: 0,
      last: null,
      hand: null,
      handPids: {},
      settled: true,
      turn: null,
      botAt: null,
      stepAt: null,
      nextAt: null,
      emptyAt: now,
      log: [],
      logId: 0,
    }
    const room = new Room(state, () => [], deps)
    const p = room.addPlayer(host.name, host.avatar, false, 0, now)
    p.offAt = now
    state.host = p.pid
    if (solo) {
      state.solo = true
      state.level = solo.level
      for (let i = 0; i < solo.bots; i++) room.addBot(undefined, now)
    }
    return { state, pid: p.pid, token: p.token }
  }

  /* ---------- Connections ---------- */

  /** A browser opened the table. It sees the public view until it proves who it is. */
  hello(c: Conn, m: Extract<ClientMsg, { t: 'hello' }>, now: number): void {
    if (m.v !== PROTOCOL) {
      c.send({ t: 'gone', why: 'reload' })
      c.close(4006, 'reload')
      return
    }
    const p = m.token ? this.s.players.find((x) => !x.bot && x.token === m.token) : undefined
    if (p) {
      const others = this.conns().filter((o) => o !== c && o.id !== c.id && o.pid === p.pid)
      if (others.length && !m.take) {
        c.send({ t: 'busy', name: p.name })
        c.send({ t: 'welcome', pid: null })
        this.sendFull(c, now)
        return
      }
      for (const o of others) {
        o.setPid(null)
        o.send({ t: 'gone', why: 'replaced' })
        o.close(4001, 'replaced')
      }
      const was = this.player(c.pid)
      this.bind(c, p, now)
      // This connection spoke for someone else until now, so that person has gone.
      if (was && was !== p && was.offAt === null && !this.conns().some((o) => o.id !== c.id && o.pid === was.pid)) was.offAt = now
    }
    c.send({ t: 'welcome', pid: c.pid })
    this.dirty = true
    this.plan(now)
    this.flush(now, c)
  }

  private bind(c: Conn, p: Player, now: number): void {
    c.setPid(p.pid)
    const wasOff = p.offAt !== null
    p.offAt = null
    this.s.emptyAt = null
    this.dirty = true
    if (wasOff && this.s.started && p.seat !== null) {
      this.say('info', `${p.name} is back`)
      // Someone who dropped out only because the connection was lost comes straight back in.
      if (p.out && p.misses > 0) {
        p.out = false
        p.misses = 0
      }
      const t = this.s.turn
      if (t && this.s.hand?.toAct === p.seat && t.ends - now < 6000) t.ends = now + 6000
    }
  }

  /** A connection closed. The player keeps the seat, the cards and the chips. */
  drop(c: Conn, now: number): void {
    const pid = c.pid
    if (pid && !this.conns().some((o) => o.id !== c.id && o.pid === pid)) {
      const p = this.player(pid)
      if (p && p.offAt === null) {
        p.offAt = now
        this.dirty = true
        if (p.seat !== null && this.s.started) this.say('info', `${p.name} lost connection`)
      }
    }
    if (!this.humansOnline() && this.s.emptyAt === null) this.s.emptyAt = now
    this.plan(now)
    this.flush(now)
  }

  /* ---------- Messages ---------- */

  handle(c: Conn, m: ClientMsg, now: number): void {
    try {
      if (m.t === 'hello') return this.hello(c, m, now)
      this.command(c, m, now)
    } catch (e) {
      if (!(e instanceof Oops) && !(e instanceof IllegalAction)) throw e
      c.send({ t: 'oops', text: e.message })
      // The page may be out of date, so show it where things stand.
      this.sendFull(c, now)
      return
    }
    this.plan(now)
    this.flush(now)
  }

  private command(c: Conn, m: Exclude<ClientMsg, { t: 'hello' }>, now: number): void {
    if (m.t === 'sit') return this.sit(c, m, now)
    const me = this.player(c.pid)
    if (!me) throw new Oops('Take a seat first.')
    const s = this.s
    const hostOnly = () => {
      if (s.host !== me.pid) throw new Oops('Only the host can do that.')
    }
    switch (m.t) {
      case 'act': {
        const h = s.hand
        // A late or doubled click is ignored rather than applied to a different decision.
        if (!h || m.hand !== h.no || m.turn !== h.turn || h.toAct === null || h.toAct !== me.seat) return
        this.act(me, { kind: m.kind, to: m.to }, now)
        me.misses = 0
        return
      }
      case 'start':
        hostOnly()
        if (s.started) return
        if (this.ready().length < 2) throw new Oops('You need at least two players.')
        s.started = true
        s.nextAt = now + FIRST_DEAL_MS
        this.say('info', 'The game has started')
        break
      case 'pause':
        hostOnly()
        if (s.paused === m.on || !s.started) return
        s.paused = m.on
        s.nextAt = null
        this.say('info', m.on ? 'The host paused the game. This hand will finish first.' : 'The game continues')
        break
      case 'lock':
        hostOnly()
        if (s.locked === m.on) return
        s.locked = m.on
        this.say('info', m.on ? 'The host closed the table to new players' : 'New players can join again')
        break
      case 'config':
        hostOnly()
        if (m.cfg.seats !== s.cfg.seats) throw new Oops('The number of seats cannot change.')
        if (JSON.stringify(m.cfg) === JSON.stringify(s.nextCfg ?? s.cfg)) return
        if (s.started) {
          s.nextCfg = m.cfg
          this.say('info', `From the next hand: blinds ${n(m.cfg.sb)} and ${n(m.cfg.bb)}, ${m.cfg.turnSecs} seconds to act`)
        } else {
          s.cfg = m.cfg
          for (const p of s.players) p.stack = p.bought = p.bought ? m.cfg.buyIn : 0
        }
        break
      case 'out':
        if (me.seat === null || me.out === m.on) return
        me.out = m.on
        me.misses = 0
        this.say('info', m.on ? `${me.name} is sitting out` : `${me.name} is back in`)
        break
      case 'paynow':
        me.payNow = m.on
        break
      case 'chips': {
        if (me.seat === null) throw new Oops('Take a seat first.')
        if (!this.canAdd(me)) throw new Oops('You can add chips when you are below the starting stack.')
        if (this.playing(me)) me.adding = true
        else this.addChips(me)
        break
      }
      case 'leave':
        this.standUp(me, now, 'left the table')
        break
      case 'show': {
        const h = s.hand
        if (!h || !this.playing(me, true)) return
        this.push(showCards(h, me.seat!))
        break
      }
      case 'say': {
        const text = cleanText(m.text, CHAT_MAX)
        if (!text) return
        if (now - me.lastSaid < 700) throw new Oops('One moment before the next message.')
        me.lastSaid = now
        this.say('chat', text, me)
        break
      }
      case 'kick': {
        hostOnly()
        const p = this.player(m.pid)
        if (!p || p === me || p.seat === null) return
        this.standUp(p, now, p.bot ? 'left the table' : 'was removed by the host')
        for (const o of this.conns()) {
          if (o.pid !== p.pid) continue
          o.setPid(null)
          o.send({ t: 'gone', why: 'kicked' })
          o.close(4003, 'removed')
        }
        // The old secret stops working, so the seat cannot simply be taken back.
        p.token = this.newToken()
        p.offAt ??= now
        break
      }
      case 'bot': {
        hostOnly()
        this.addBot(m.seat, now)
        break
      }
      case 'skip':
        if (!this.canSkip(me)) return
        this.finishHand(now)
        // Everybody gets the finished table at once instead of every single move.
        this.ev = []
        for (const o of this.conns()) this.sendFull(o, now)
        this.dirty = false
        s.nextAt = now + SKIP_DEAL_MS
        return
      case 'level':
        hostOnly()
        if ((s.level ?? 'normal') === m.level) return
        s.level = m.level
        this.say('info', `The computer players now play at the ${m.level} level`)
        break
    }
    this.dirty = true
  }

  private addBot(want: number | undefined, now: number): void {
    const s = this.s
    const seat = this.freeSeat(want)
    if (seat === null) throw new Oops('Every seat is taken.')
    const names = BOT_NAMES.filter((x) => !s.players.some((p) => p.name === x))
    const name = names.length ? names[this.rnd(names.length)] : `Computer ${s.nextPid}`
    const looks = BOT_LOOKS[name] ?? AVATARS
    const p = this.addPlayer(name, looks[this.rnd(looks.length)], true, seat, now)
    this.say('info', `${p.name}, a computer player, sat down`)
  }

  private sit(c: Conn, m: Extract<ClientMsg, { t: 'sit' }>, now: number): void {
    const s = this.s
    let p = this.player(c.pid)
    if (p && p.seat !== null) {
      // Changed their mind before the place was given up.
      if (p.leaving) {
        p.leaving = false
        this.say('info', `${p.name} stays`)
      }
      return
    }
    const seat = this.freeSeat(m.seat)
    if (seat === null) throw new Oops('Every seat is taken. You can watch until one is free.')
    if (p) {
      // Same person sitting down again: the stack is the one they stood up with.
      p.avatar = this.freeLook(p.avatar)
      p.seat = seat
      p.out = false
      p.misses = 0
      p.leaving = false
      p.owesBB = s.started && s.last !== null
      p.owesSB = false
      p.payNow = false
    } else {
      if (s.locked) throw new Oops('The host has closed this table to new players.')
      const name = cleanText(m.name, NAME_MAX)
      if (!name) throw new Oops('Please type a name.')
      p = this.addPlayer(name, m.avatar, false, seat, now)
      c.setPid(p.pid)
      c.send({ t: 'welcome', pid: p.pid, token: p.token })
      s.emptyAt = null
      if (!s.players.some((x) => x.pid === s.host && x.seat !== null)) s.host = p.pid
    }
    this.say('info', `${p.name} sat down`)
    // Somebody who was playing without a clock gets their full time from now on.
    if (s.turn && s.hand?.status === 'betting' && this.seated().filter((x) => !x.bot).length === 2) {
      s.turn.from = Math.max(now, s.turn.from)
      s.turn.ends = s.turn.from + s.cfg.turnSecs * 1000
    }
    this.dirty = true
  }

  /* ---------- Players ---------- */

  private player(pid: string | null | undefined): Player | undefined {
    return pid ? this.s.players.find((p) => p.pid === pid) : undefined
  }

  /** Nobody at the table looks like somebody else, so a character that is taken becomes another one. */
  private freeLook(want: Avatar): Avatar {
    const used = new Set(this.s.players.filter((p) => p.seat !== null).map((p) => p.avatar))
    if (!used.has(want)) return want
    const free = AVATARS.filter((a) => !used.has(a))
    return free.length ? free[this.rnd(free.length)] : want
  }

  private addPlayer(rawName: string, avatar: Avatar, bot: boolean, seat: number, now: number): Player {
    const s = this.s
    if (s.players.length >= MAX_PLAYERS) throw new Oops('Too many people have played at this table. Please start a new one.')
    let name = cleanText(rawName, NAME_MAX) || 'Player'
    const taken = (x: string) => s.players.some((p) => p.name.toLowerCase() === x.toLowerCase())
    for (let i = 2; taken(name); i++) name = `${[...cleanText(rawName, NAME_MAX)].slice(0, NAME_MAX - 3).join('')} ${i}`
    const p: Player = {
      pid: `p${s.nextPid++}`,
      token: this.newToken(),
      name,
      avatar: this.freeLook(avatar),
      bot,
      seat,
      stack: s.cfg.buyIn,
      bought: s.cfg.buyIn,
      out: false,
      // Someone who joins a running game waits for the big blind or pays it to come in.
      owesBB: s.started && s.last !== null,
      owesSB: false,
      payNow: bot,
      adding: false,
      leaving: false,
      misses: 0,
      bank: BANK_START_MS,
      offAt: null,
      lastSaid: now - 60_000,
      hands: 0,
      won: 0,
      biggest: 0,
    }
    s.players.push(p)
    return p
  }

  private seated(): Player[] {
    return this.s.players.filter((p) => p.seat !== null)
  }

  private freeSeat(want?: number): number | null {
    const taken = new Set(this.seated().map((p) => p.seat))
    // A player who left mid-hand still has cards at that place until the hand ends.
    if (this.s.hand && this.s.hand.status !== 'done') for (const p of this.s.hand.players) taken.add(p.seat)
    const free = Array.from({ length: this.s.cfg.seats }, (_, i) => i).filter((i) => !taken.has(i))
    if (want !== undefined) return free.includes(want) ? want : null
    if (!free.length) return null
    // Spread people out: take the place furthest from anyone else.
    const size = this.s.cfg.seats
    const gap = (i: number) =>
      Math.min(size, ...[...taken].map((t) => Math.min((i - t! + size) % size, (t! - i + size) % size)))
    return free.reduce((a, b) => (gap(b) > gap(a) ? b : a))
  }

  /** Whether this player has cards in the hand on the table. */
  private playing(p: Player, evenIfDone = false): boolean {
    const h = this.s.hand
    return !!h && p.seat !== null && this.s.handPids[p.seat] === p.pid && !!playerAt(h, p.seat) && (evenIfDone || h.status !== 'done')
  }

  private humansOnline(): boolean {
    return this.s.players.some((p) => !p.bot && p.offAt === null && p.seat !== null)
  }

  /** You are out of this hand and only computers play on. */
  private canSkip(p: Player): boolean {
    const h = this.s.hand
    if (!h || h.status === 'done' || !this.alone(p)) return false
    const mine = p.seat !== null && this.playing(p) ? playerAt(h, p.seat) : undefined
    return !mine || mine.folded
  }

  /** Lets the computers play the rest of the hand without waiting for pictures. */
  private finishHand(now: number): void {
    const s = this.s
    const h = s.hand!
    for (let guard = 0; h.status !== 'done' && guard < 400; guard++) {
      if (h.status === 'runout') this.push(stepRunout(h), now)
      else {
        const p = this.player(s.handPids[h.toAct!])!
        if (!p.bot) return
        this.botAct(p, now)
      }
    }
  }

  /** The only person at a table of computers. Nobody is waiting, so there is no clock. */
  private alone(p: Player | undefined): boolean {
    return !!p && !p.bot && this.seated().filter((x) => !x.bot).length === 1
  }

  private canPlay(p: Player): boolean {
    return p.seat !== null && !p.out && !p.leaving && (p.stack > 0 || p.adding)
  }

  private ready(): Player[] {
    return this.seated().filter((p) => this.canPlay(p))
  }

  private canAdd(p: Player): number {
    if (p.seat === null || p.leaving) return 0
    const h = this.s.hand
    const now = this.playing(p) ? playerAt(h!, p.seat)! : null
    const chips = now ? now.stack + now.total + now.dead : p.stack
    return Math.max(0, (this.s.nextCfg ?? this.s.cfg).buyIn - chips)
  }

  private addChips(p: Player): void {
    p.adding = false
    const add = (this.s.nextCfg ?? this.s.cfg).buyIn - p.stack
    if (add <= 0) return
    p.stack += add
    p.bought += add
    p.out = false
    p.misses = 0
    this.say('info', `${p.name} added ${n(add)} chips`)
  }

  private standUp(p: Player, now: number, why: string): void {
    if (p.seat === null || p.leaving) return
    this.say('info', `${p.name} ${why}`)
    if (this.playing(p, true)) {
      // The place stays until the next hand, so the result on the table still makes sense.
      p.leaving = true
      if (this.playing(p)) this.push(leaveHand(this.s.hand!, p.seat), now)
    } else this.freeUp(p)
    this.dirty = true
    if (this.s.host === p.pid) this.passHost()
  }

  private clearLeavers(): void {
    for (const p of this.seated()) if (p.leaving) this.freeUp(p)
  }

  private freeUp(p: Player): void {
    p.seat = null
    p.leaving = false
    p.adding = false
    p.out = false
  }

  private passHost(): void {
    const next =
      this.seated().find((p) => !p.bot && !p.leaving && p.offAt === null && p.pid !== this.s.host) ??
      this.seated().find((p) => !p.bot && !p.leaving && p.pid !== this.s.host)
    if (!next) return
    this.s.host = next.pid
    this.say('info', `${next.name} is now the host`)
    this.dirty = true
  }

  /* ---------- Playing ---------- */

  private act(p: Player, a: Action, now: number, why?: 'timeout'): void {
    const h = this.s.hand!
    const t = this.s.turn
    if (t && now > t.ends && !this.alone(p)) p.bank = Math.max(0, p.bank - (now - t.ends))
    this.push(applyAction(h, p.seat!, a, why), now)
  }

  /** Takes in what the engine reports: log lines, timers, and settling when the hand is over. */
  private push(events: HandEvent[], now?: number): void {
    if (!events.length) return
    this.dirty = true
    this.ev.push(...events)
    const s = this.s
    const h = s.hand!
    for (const e of events) this.tell(e)
    if (now === undefined) return
    const busy = eventsMs(events)
    s.stepAt = null
    if (h.status === 'done') this.settle(now + busy)
    else if (h.status === 'runout') {
      const next = h.street === 'preflop' ? 'flop' : h.street === 'flop' ? 'turn' : h.street === 'turn' ? 'river' : 'showdown'
      s.stepAt = now + busy + PACE.suspense[next]
      s.turn = null
      s.botAt = null
    } else if (!s.turn || s.turn.no !== h.turn) {
      const from = now + busy
      s.turn = { no: h.turn, from, ends: from + s.cfg.turnSecs * 1000 }
      const p = this.player(s.handPids[h.toAct!])
      // As long as a person still has cards, computer players take their time like anybody else.
      const watched = h.players.some((x) => !x.folded && !this.player(s.handPids[x.seat])?.bot)
      s.botAt = p?.bot ? from + thinkingMs(this.rnd, watched) : null
    }
  }

  private name(seat: number): string {
    return this.player(this.s.handPids[seat])?.name ?? 'Player'
  }

  private tell(e: HandEvent): void {
    switch (e.e) {
      case 'start':
        this.say('hand', `Hand ${e.no}`)
        break
      case 'post':
        if (e.kind === 'sb' || e.kind === 'bb')
          this.say('act', `${this.name(e.seat)} posts the ${e.kind === 'sb' ? 'small' : 'big'} blind, ${n(e.amount)}`)
        else this.say('act', `${this.name(e.seat)} pays ${n(e.amount)} to come in`)
        break
      case 'act': {
        const who = this.name(e.seat)
        const line =
          e.kind === 'fold'
            ? `${who} folds${e.why === 'timeout' ? ' (out of time)' : ''}`
            : e.kind === 'check'
              ? `${who} checks${e.why === 'timeout' ? ' (out of time)' : ''}`
              : e.kind === 'call'
                ? `${who} calls ${n(e.add)}`
                : e.opening
                  ? `${who} bets ${n(e.bet)}`
                  : `${who} raises to ${n(e.bet)}`
        this.say('act', e.allIn && e.kind !== 'fold' && e.kind !== 'check' ? `${line} and is all in` : line)
        break
      }
      case 'refund':
        this.say('act', `${n(e.amount)} that nobody matched goes back to ${this.name(e.seat)}`)
        break
      case 'street':
        this.say('street', `${e.street[0].toUpperCase()}${e.street.slice(1)}: ${e.cards.join(' ')}`)
        break
      case 'reveal':
        this.say('act', `${this.name(e.seat)} shows ${e.cards.join(' ')}${e.hand ? `, ${e.hand.toLowerCase()}` : ''}`)
        break
      case 'award': {
        const a = e.award
        const which = a.pots < 2 ? 'the pot' : a.pot === 0 ? 'the main pot' : a.pots === 2 ? 'the side pot' : `side pot ${a.pot}`
        for (const w of a.winners)
          this.say(
            'win',
            `${this.name(w.seat)} ${a.winners.length > 1 ? 'shares' : 'wins'} ${which}, ${n(w.amount)}${a.hand ? `, with ${a.hand.toLowerCase()}` : ''}`,
          )
        break
      }
    }
  }

  private settle(doneAt: number): void {
    const s = this.s
    const h = s.hand!
    if (s.settled) return
    s.settled = true
    s.turn = null
    s.botAt = null
    s.stepAt = null
    const wins = new Map<number, number>()
    for (const a of h.awards) for (const w of a.winners) wins.set(w.seat, (wins.get(w.seat) ?? 0) + w.amount)
    for (const hp of h.players) {
      const p = this.player(s.handPids[hp.seat])
      if (!p) continue
      p.stack = hp.stack
      p.hands++
      p.bank = Math.min(BANK_MAX_MS, p.bank + BANK_PER_HAND_MS)
      const got = wins.get(hp.seat) ?? 0
      if (got > 0) {
        p.won++
        p.biggest = Math.max(p.biggest, got)
      }
      if (p.leaving) continue
      if (p.adding) this.addChips(p)
      else if (p.bot && p.stack === 0) this.addChips(p)
    }
    s.nextAt = doneAt + PACE.betweenHands
  }

  private deal(now: number): boolean {
    const s = this.s
    if (s.nextCfg) {
      s.cfg = s.nextCfg
      s.nextCfg = null
    }
    for (const p of this.seated()) if (p.adding) this.addChips(p)
    const seats = this.seated().map((p) => ({
      seat: p.seat!,
      ready: this.canPlay(p),
      owesBB: p.owesBB,
      owesSB: p.owesSB,
      payNow: p.payNow,
    }))
    const at = (seat: number) => this.seated().find((p) => p.seat === seat)!
    const bbStillThere = !!s.last && at(s.last.bb)?.pid === s.last.bbPid
    const plan = planDeal(seats, s.last, bbStillThere, this.rnd)
    if (!plan) return false

    // Blinds that pass over someone who is not playing are owed when that player comes back.
    if (s.last) {
      for (const p of this.seated()) {
        if (plan.players.some((x) => x.seat === p.seat)) continue
        if (between(s.last.bb, p.seat!, plan.bbSeat)) p.owesBB = true
        if (p.seat === s.last.bb && p.pid === s.last.bbPid) p.owesSB = true
      }
    }

    s.handNo++
    s.last = { ...plan.next, bbPid: at(plan.bbSeat).pid }
    s.handPids = {}
    const { sb, bb } = s.cfg
    const { hand, events } = startHand({
      no: s.handNo,
      sb,
      bb,
      button: plan.button,
      sbSeat: plan.sbSeat,
      bbSeat: plan.bbSeat,
      rnd: this.rnd,
      players: plan.players.map((x) => {
        const p = at(x.seat)
        s.handPids[x.seat] = p.pid
        p.owesBB = p.owesSB = false
        if (!p.bot) p.payNow = false
        return {
          seat: x.seat,
          stack: p.stack,
          ...(x.post === 'bb' || x.post === 'both' ? { post: bb } : {}),
          ...(x.post === 'sb' || x.post === 'both' ? { dead: sb } : {}),
        }
      }),
    })
    s.hand = hand
    s.settled = false
    s.turn = null
    s.nextAt = null
    this.push(events, now)
    return true
  }

  /* ---------- Time ---------- */

  /** Does everything that has come due. Safe to call at any moment. */
  tick(now: number): void {
    const s = this.s
    // Several short steps can fall due together after a quiet spell.
    for (let guard = 0; guard < 12; guard++) {
      const h = s.hand
      if (h && h.status === 'runout' && s.stepAt !== null && now >= s.stepAt) {
        this.push(stepRunout(h), now)
        continue
      }
      if (h && h.status === 'betting' && h.toAct !== null && s.turn) {
        const p = this.player(s.handPids[h.toAct])!
        if (p.bot && s.botAt !== null && now >= s.botAt) {
          this.botAct(p, now)
          continue
        }
        if (!p.bot && now >= this.turnLimit(p)) {
          const away = p.offAt !== null
          const legal = legalFor(h, h.toAct)!
          if (away) p.bank = Math.max(p.bank, 0)
          else if (!p.out) p.bank = 0
          s.turn.ends = Math.max(s.turn.ends, now)
          this.act(p, { kind: legal.canCheck ? 'check' : 'fold' }, now, 'timeout')
          p.misses++
          if (!p.out && !p.leaving && (away || p.misses >= 2)) {
            p.out = true
            this.say('info', `${p.name} is sitting out`)
          }
          continue
        }
      }
      if (s.nextAt !== null && now >= s.nextAt) {
        s.nextAt = null
        this.clearLeavers()
        s.hand = null
        s.handPids = {}
        this.dirty = true
        if (this.canDeal()) this.deal(now)
        continue
      }
      break
    }

    for (const p of this.seated()) {
      if (!p.bot && p.offAt !== null && now - p.offAt >= SEAT_HOLD_MS && !p.leaving && this.humansOnline()) {
        this.standUp(p, now, 'was away too long and left the seat')
      }
    }
    const host = this.player(s.host)
    if (this.hostIsAway(host, now)) this.passHost()

    this.plan(now)
    this.flush(now)
  }

  private hostIsAway(host: Player | undefined, now: number): boolean {
    const someoneElse = this.seated().some((p) => !p.bot && p.offAt === null && p.pid !== this.s.host)
    if (!someoneElse) return false
    return !host || host.seat === null || (host.offAt !== null && now - host.offAt >= HOST_HANDOVER_MS)
  }

  /** The moment a player's turn is taken away. */
  private turnLimit(p: Player): number {
    const t = this.s.turn!
    if (this.alone(p) && !p.out && !p.leaving) return Infinity
    if (p.offAt !== null) return p.out ? t.from + AWAY_ACT_MS : t.ends
    return t.ends + p.bank
  }

  private botAct(p: Player, now: number): void {
    const you = this.youView(p)
    const table = this.tableView()
    let a: Action
    try {
      a = chooseAction(table, you, this.rnd, this.s.level)
      this.act(p, a, now)
    } catch (e) {
      if (!(e instanceof IllegalAction)) throw e
      this.act(p, { kind: you.legal!.canCheck ? 'check' : 'fold' }, now)
    }
  }

  /** Plans the next hand when one can be played. */
  private plan(now: number): void {
    const s = this.s
    if (s.hand && s.hand.status !== 'done') return
    if (s.nextAt === null) this.clearLeavers()
    const go = this.canDeal()
    if (go && s.nextAt === null) {
      s.nextAt = now + FIRST_DEAL_MS
      this.dirty = true
    }
    // A finished hand is still cleared away on time when no new one can follow.
    if (!go && !s.hand) s.nextAt = null
  }

  private canDeal(): boolean {
    return this.s.started && !this.s.paused && this.humansOnline() && this.ready().length >= 2
  }

  /** When `tick` next has something to do, or null. */
  wakeAt(): number | null {
    const s = this.s
    const t: number[] = []
    const h = s.hand
    if (h?.status === 'runout' && s.stepAt !== null) t.push(s.stepAt)
    if (h?.status === 'betting' && h.toAct !== null && s.turn) {
      const p = this.player(s.handPids[h.toAct])!
      const at = p.bot ? (s.botAt ?? s.turn.from) : this.turnLimit(p)
      if (Number.isFinite(at)) t.push(at)
    }
    if (s.nextAt !== null) t.push(s.nextAt)
    if (this.humansOnline()) {
      for (const p of this.seated()) if (!p.bot && p.offAt !== null && !p.leaving) t.push(p.offAt + SEAT_HOLD_MS)
      const host = this.player(s.host)
      if (host && host.offAt !== null && this.seated().some((p) => !p.bot && p.offAt === null && p !== host))
        t.push(host.offAt + HOST_HANDOVER_MS)
    }
    if (s.emptyAt !== null) t.push(s.emptyAt + TABLE_EXPIRY_MS)
    return t.length ? Math.min(...t) : null
  }

  expired(now: number): boolean {
    return this.s.emptyAt !== null && now - this.s.emptyAt >= TABLE_EXPIRY_MS
  }

  /* ---------- What each person sees ---------- */

  private say(k: LogLine['k'], text: string, by?: Player): void {
    const line: LogLine = { id: ++this.s.logId, k, text, ...(by ? { who: by.name, pid: by.pid } : {}) }
    this.s.log.push(line)
    if (this.s.log.length > LOG_KEEP) this.s.log.splice(0, this.s.log.length - LOG_KEEP)
    this.fresh.push(line)
    this.dirty = true
  }

  /** The public table. Built field by field, so a new secret can never slip in by accident. */
  tableView(): TableView {
    const s = this.s
    const h = s.hand
    const seats: (SeatView | null)[] = Array.from({ length: s.cfg.seats }, () => null)
    for (const p of this.seated()) {
      const hp = this.playing(p, true) ? playerAt(h!, p.seat!) : undefined
      seats[p.seat!] = {
        seat: p.seat!,
        pid: p.pid,
        name: p.name,
        avatar: p.avatar,
        bot: p.bot,
        host: p.pid === s.host,
        online: p.bot || p.offAt === null,
        stack: hp && h!.status !== 'done' ? hp.stack : p.stack,
        out: p.out,
        waiting: s.started && !p.out && p.stack > 0 && !hp && (p.owesBB || p.owesSB),
        inHand: !!hp,
        folded: hp?.folded ?? false,
        allIn: hp?.allIn ?? false,
        bet: hp?.bet ?? 0,
        said: hp?.said ?? null,
        cards: hp?.shown ? [hp.cards[0], hp.cards[1]] : null,
        mucked: hp?.mucked ?? false,
      }
    }
    let hand: HandView | null = null
    if (h) {
      const actor = h.toAct !== null ? this.player(s.handPids[h.toAct]) : undefined
      const t = s.turn
      hand = {
        no: h.no,
        status: h.status,
        street: h.street,
        board: [...h.board],
        button: h.button,
        sbSeat: h.sbSeat,
        bbSeat: h.bbSeat,
        pots:
          h.status === 'done'
            ? []
            : buildPots(h.players.map((p) => ({ seat: p.seat, total: p.total - p.bet, dead: p.dead, folded: p.folded }))),
        total: h.status === 'done' ? 0 : h.players.reduce((sum, p) => sum + p.total + p.dead, 0),
        toAct: h.toAct,
        turn: h.turn,
        currentBet: h.currentBet,
        turnFrom: t?.from ?? 0,
        turnEnds: this.alone(actor) ? 0 : (t?.ends ?? 0),
        bankEnds: this.alone(actor) ? 0 : t && actor && !actor.bot && actor.offAt === null ? t.ends + actor.bank : (t?.ends ?? 0),
        awards: h.awards.map((a) => ({
          pot: a.pot,
          pots: a.pots,
          amount: a.amount,
          winners: a.winners.map((w) => ({ seat: w.seat, amount: w.amount })),
          ...(a.hand ? { hand: a.hand } : {}),
          ...(a.best ? { best: [...a.best] } : {}),
        })),
        showdown: h.showdown,
      }
    }
    const scores: ScoreLine[] = s.players.map((p) => {
      const hp = this.playing(p) ? playerAt(h!, p.seat!) : undefined
      return {
        pid: p.pid,
        name: p.name,
        avatar: p.avatar,
        bot: p.bot,
        seated: p.seat !== null,
        bought: p.bought,
        chips: hp ? hp.stack : p.stack,
        hands: p.hands,
        won: p.won,
        biggest: p.biggest,
      }
    })
    return {
      code: s.code,
      cfg: s.cfg,
      nextCfg: s.nextCfg,
      started: s.started,
      paused: s.paused,
      locked: s.locked,
      solo: !!s.solo,
      level: s.level ?? 'normal',
      nextAt: s.nextAt,
      watching: this.conns().filter((c) => !c.pid).length,
      seats,
      hand,
      scores,
    }
  }

  /** The private part: only ever sent to the player it belongs to. */
  youView(p: Player): You {
    const s = this.s
    const hp = this.playing(p, true) ? playerAt(s.hand!, p.seat!) : undefined
    const running = hp && s.hand!.status !== 'done'
    return {
      pid: p.pid,
      name: p.name,
      avatar: p.avatar,
      seat: p.seat,
      host: p.pid === s.host,
      cards: hp ? [hp.cards[0], hp.cards[1]] : null,
      legal: hp ? legalFor(s.hand!, p.seat!) : null,
      stack: running ? hp.stack : p.stack,
      owes: hp ? 0 : (p.owesBB ? s.cfg.bb : 0) + (p.owesSB ? s.cfg.sb : 0),
      payNow: p.payNow,
      canShow: !!hp && s.hand!.status === 'done' && !hp.shown,
      canSkip: this.canSkip(p),
      canAdd: this.canAdd(p),
      adding: p.adding,
      leaving: p.leaving,
    }
  }

  private message(c: Conn, now: number, full: boolean): ServerMsg {
    const p = this.player(c.pid)
    return {
      t: 'up',
      now,
      table: this.tableView(),
      you: p ? this.youView(p) : null,
      ev: full ? [] : this.ev,
      log: full ? this.s.log : this.fresh,
      ...(full ? { all: true } : {}),
    }
  }

  /** The whole picture for one connection. */
  sendFull(c: Conn, now: number): void {
    c.send(this.message(c, now, true))
  }

  /** Sends everyone what changed. `full` is a connection that needs the whole picture instead. */
  private flush(now: number, full?: Conn): void {
    if (this.dirty) {
      for (const c of this.conns()) if (!full || c.id !== full.id) c.send(this.message(c, now, false))
    }
    if (full) this.sendFull(full, now)
    this.ev = []
    this.fresh = []
    this.dirty = false
  }
}

const BOT_NAMES = [
  'Mr Biscuit',
  'Professor Dot',
  'Captain Tilt',
  'Lady Luck',
  'Old Ferris',
  'Tea Pot',
  'Nimbus',
  'Buttons',
  'Marigold',
  'Sir Folds',
  'Peanut',
  'Gizmo',
]
/** Some of them should look the way their name sounds. */
const BOT_LOOKS: Record<string, readonly Avatar[]> = {
  'Mr Biscuit': ['greentie', 'smoke', 'denim'],
  'Captain Tilt': ['smoke', 'hoodie', 'denim'],
  'Lady Luck': ['violet', 'noir', 'umber'],
  'Old Ferris': ['tweed'],
  'Sir Folds': ['orchid', 'greentie'],
  Marigold: ['knit', 'specs', 'blush'],
}
