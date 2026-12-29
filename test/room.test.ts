import { beforeEach, describe, expect, it } from 'vitest'
import { freshDeck } from '../shared/cards'
import { checkSolo, DEFAULT_CONFIG, PROTOCOL, type Solo, type TableConfig } from '../shared/config'
import { parseClient, type ClientMsg, type ServerMsg, type TableView, type You } from '../shared/protocol'
import { Room, SEAT_HOLD_MS, TABLE_EXPIRY_MS, type Conn, type RoomState } from '../server/room'
import { seeded } from './helpers'

type Up = Extract<ServerMsg, { t: 'up' }>

class Browser implements Conn {
  pid: string | null = null
  got: ServerMsg[] = []
  open = true
  token?: string
  constructor(
    public id: string,
    private w: World,
  ) {}
  setPid(p: string | null) {
    this.pid = p
  }
  send(m: ServerMsg) {
    // Through text and back, exactly as over a network.
    const copy = JSON.parse(JSON.stringify(m)) as ServerMsg
    this.got.push(copy)
    if (copy.t === 'welcome' && copy.token) this.token = copy.token
  }
  close() {
    this.open = false
    this.w.conns = this.w.conns.filter((c) => c !== this)
  }
  say(m: ClientMsg) {
    this.w.room.handle(this, m, this.w.now)
    this.w.check()
  }
  /** The network drops: no goodbye. */
  lose() {
    this.w.conns = this.w.conns.filter((c) => c !== this)
    this.w.room.drop(this, this.w.now)
  }
  get last(): Up {
    return this.got.filter((m): m is Up => m.t === 'up').at(-1)!
  }
  get table(): TableView {
    return this.last.table
  }
  get you(): You {
    return this.last.you!
  }
  get oops() {
    return this.got.filter((m) => m.t === 'oops').map((m) => (m as { text: string }).text)
  }
  act(kind: 'fold' | 'check' | 'call' | 'raise', to?: number) {
    const h = this.table.hand!
    this.say({ t: 'act', hand: h.no, turn: h.turn, kind, ...(to !== undefined ? { to } : {}) })
  }
}

class World {
  now = 1_000_000
  conns: Browser[] = []
  room: Room
  state: RoomState
  host: Browser
  n = 0
  rnd = seeded(42)
  constructor(cfg: Partial<TableConfig> = {}, seed = 42, solo: Solo | null = null) {
    this.rnd = seeded(seed)
    const made = Room.create('ABC234', { ...DEFAULT_CONFIG, ...cfg }, { name: 'Asha', avatar: 'violet' }, this.now, { rnd: this.rnd }, solo)
    this.state = made.state
    this.room = new Room(this.state, () => this.conns, { rnd: this.rnd })
    this.host = this.connect(made.token)
  }
  connect(token?: string, take = false): Browser {
    const b = new Browser(`c${this.n++}`, this)
    this.conns.push(b)
    b.token = token
    b.say({ t: 'hello', v: PROTOCOL, ...(token ? { token } : {}), take })
    return b
  }
  join(name: string, seat?: number): Browser {
    const b = this.connect()
    b.say({ t: 'sit', name, avatar: 'knit', ...(seat !== undefined ? { seat } : {}) })
    return b
  }
  /** Runs the clock forward, waking the room exactly when it asks to be woken. */
  run(ms: number) {
    const end = this.now + ms
    for (let i = 0; i < 10_000; i++) {
      const at = this.room.wakeAt()
      if (at === null || at > end) break
      this.now = Math.max(this.now, at)
      this.room.tick(this.now)
      this.check()
    }
    this.now = end
  }
  until(what: () => boolean, max = 600_000) {
    const end = this.now + max
    while (!what()) {
      const at = this.room.wakeAt()
      if (at === null || at > end) throw new Error('nothing more happens')
      this.now = Math.max(this.now, at)
      this.room.tick(this.now)
      this.check()
    }
  }
  /** Simulates the server going to sleep and being loaded again from storage. */
  reload() {
    this.state = JSON.parse(JSON.stringify(this.room.s))
    this.room = new Room(this.state, () => this.conns, { rnd: this.rnd })
  }
  /** Chips at the table must always equal chips bought. */
  check() {
    const s = this.room.s
    const live = s.hand && s.hand.status !== 'done' ? s.hand : null
    let have = 0
    for (const p of s.players) {
      const hp = live && p.seat !== null && s.handPids[p.seat] === p.pid ? live.players.find((x) => x.seat === p.seat) : undefined
      have += hp ? hp.stack + hp.total + hp.dead : p.stack
    }
    expect(have).toBe(s.players.reduce((n, p) => n + p.bought, 0))
  }
  actor(): Browser {
    return this.conns.find((c) => c.pid && c.last.you?.legal)!
  }
}

let w: World
beforeEach(() => {
  w = new World()
})
const startWith = (...names: string[]) => {
  const bs = [w.host, ...names.map((x) => w.join(x))]
  w.host.say({ t: 'start' })
  w.until(() => !!w.room.s.hand)
  return bs
}

describe('joining', () => {
  it('the maker is seated and is the host; friends sit down with a name', () => {
    const b = w.join('Ravi')
    expect(w.host.you).toMatchObject({ host: true, seat: 0, stack: 2000 })
    expect(b.you.host).toBe(false)
    expect(b.table.seats.filter(Boolean)).toHaveLength(2)
    expect(b.table.started).toBe(false)
  })

  it('people can watch without a seat', () => {
    const v = w.connect()
    expect(v.last.you).toBeNull()
    v.say({ t: 'act', hand: 1, turn: 1, kind: 'fold' })
    expect(v.oops).toEqual(['Take a seat first.'])
    expect(w.host.table.watching).toBe(1)
  })

  it('makes copied names different and cleans up odd ones', () => {
    expect(w.join('asha').you.name).toBe('asha 2')
    expect(w.join('  \u202eEvil\u0000  Name That Is Far Too Long ').you.name).toBe('Evil Name That')
    const b = w.join('\u200b\u200b')
    expect(b.oops).toEqual(['Please type a name.'])
  })

  it('refuses a taken seat, a full table and a closed table', () => {
    w = new World({ seats: 2 })
    const a = w.connect()
    a.say({ t: 'sit', name: 'A', avatar: 'denim', seat: 0 })
    expect(a.oops).toHaveLength(1)
    w.host.say({ t: 'lock', on: true })
    a.say({ t: 'sit', name: 'A', avatar: 'denim' })
    expect(a.oops.at(-1)).toMatch(/closed/)
    w.host.say({ t: 'lock', on: false })
    a.say({ t: 'sit', name: 'A', avatar: 'denim' })
    expect(a.you.seat).toBe(1)
    const b = w.join('B')
    expect(b.oops.at(-1)).toMatch(/taken/)
  })

  it('only the host can start, pause, add computer players and remove people', () => {
    const b = w.join('Ravi')
    for (const m of [{ t: 'start' }, { t: 'pause', on: true }, { t: 'bot' }, { t: 'kick', pid: 'p1' }, { t: 'lock', on: true }] as ClientMsg[]) b.say(m)
    expect(b.oops).toHaveLength(5)
    expect(w.room.s.started).toBe(false)
  })

  it('needs two players to start', () => {
    w.host.say({ t: 'start' })
    expect(w.host.oops).toEqual(['You need at least two players.'])
  })
})

describe('coming back', () => {
  it('a refresh gives back the same seat, cards and turn', () => {
    const [a, b] = startWith('Ravi')
    const before = { a: a.you, b: b.you }
    a.lose()
    b.lose()
    w.reload()
    const a2 = w.connect(a.token)
    const b2 = w.connect(b.token)
    expect(a2.you).toEqual(before.a)
    expect(b2.you).toEqual(before.b)
    expect(a2.you.cards).toHaveLength(2)
  })

  it('a second window is asked before it takes over the seat', () => {
    const again = w.connect(w.host.token)
    expect(again.got.some((m) => m.t === 'busy')).toBe(true)
    expect(again.last.you).toBeNull()
    again.say({ t: 'hello', v: PROTOCOL, token: w.host.token, take: true })
    expect(again.you.pid).toBe('p1')
    expect(w.host.open).toBe(false)
    expect(w.host.got.at(-1)).toEqual({ t: 'gone', why: 'replaced' })
  })

  it('a connection that takes up another seat no longer keeps its first one online', () => {
    const b = w.join('Ravi')
    const first = b.pid
    b.say({ t: 'hello', v: PROTOCOL, token: w.host.token, take: true })
    expect(b.pid).toBe('p1')
    expect(b.table.seats.find((s) => s?.pid === first)!.online).toBe(false)
  })

  it('a made-up token gets nothing', () => {
    const x = w.connect('0'.repeat(32))
    expect(x.last.you).toBeNull()
  })

  it('a player whose connection drops is folded, sat out, and dealt back in on return', () => {
    const [a, b, c] = startWith('Ravi', 'Mina')
    const gone = [a, b, c].find((x) => x.you.legal)!
    const pid = gone.pid!
    gone.lose()
    const others = [a, b, c].filter((x) => x !== gone)
    expect(others[0].table.seats.find((s) => s?.pid === pid)!.online).toBe(false)
    w.until(() => w.room.s.players.find((p) => p.pid === pid)!.out)
    expect(others[0].table.seats.find((s) => s?.pid === pid)).toMatchObject({ folded: true, out: true })
    const back = w.connect(gone.token)
    expect(back.you.seat).not.toBeNull()
    expect(w.room.s.players.find((p) => p.pid === pid)!.out).toBe(false)
  })

  it('an all-in player who disconnects still plays for the pot', () => {
    const [a, b] = startWith('Ravi')
    const first = w.actor()
    const other = first === a ? b : a
    first.act('raise', first.you.legal!.maxTo)
    first.lose()
    other.act('call')
    w.until(() => w.room.s.hand?.status === 'done')
    expect(w.room.s.hand!.showdown).toBe(true)
  })

  it('the seat is kept for ten minutes and the chips for longer', () => {
    const [a, b, c] = startWith('Ravi', 'Mina')
    void a
    void c
    b.lose()
    w.run(SEAT_HOLD_MS + 60_000)
    const p = w.room.s.players.find((x) => x.pid === b.pid)!
    expect(p.seat).toBeNull()
    const chips = p.stack
    const back = w.connect(b.token)
    expect(back.you.seat).toBeNull()
    back.say({ t: 'sit', name: 'whatever', avatar: 'denim' })
    expect(back.you).toMatchObject({ name: 'Ravi', stack: chips })
  })

  it('the host role moves on when the host is gone, but not for a short drop', () => {
    const [a, b] = startWith('Ravi')
    a.lose()
    w.run(30_000)
    expect(w.room.s.host).toBe('p1')
    w.run(90_000)
    expect(w.room.s.host).toBe(b.pid)
  })

  it('an abandoned table stops dealing and is finally thrown away', () => {
    const [a, b] = startWith('Ravi')
    a.lose()
    b.lose()
    w.run(600_000)
    const hands = w.room.s.handNo
    w.run(3_600_000)
    expect(w.room.s.handNo).toBe(hands)
    expect(w.room.expired(w.now)).toBe(false)
    w.run(TABLE_EXPIRY_MS)
    expect(w.room.expired(w.now)).toBe(true)
  })
})

describe('the clock', () => {
  it('time runs out, then the extra time, then the hand is folded', () => {
    startWith('Ravi')
    const a = w.actor()
    const from = w.room.s.turn!.from
    expect(from).toBeGreaterThan(w.now) // the clock waits for the cards to be dealt
    w.run(from - w.now + DEFAULT_CONFIG.turnSecs * 1000 + 29_000)
    expect(w.room.s.hand!.status).toBe('betting')
    w.run(1500)
    expect(w.room.s.hand!.status).toBe('done')
    expect(w.room.s.log.some((l) => l.text.includes('out of time'))).toBe(true)
    expect(w.room.s.players.find((p) => p.pid === a.pid)!.bank).toBeLessThan(2000)
  })

  it('checks instead of folding when checking is free', () => {
    startWith('Ravi')
    w.actor().act('call')
    const bb = w.actor()
    w.run(120_000)
    expect(w.room.s.log.find((l) => l.text.includes('out of time'))!.text).toBe(
      `${bb.you.name} checks (out of time)`,
    )
  })

  it('two missed turns in a row sit a player out until they return', () => {
    const [a, b] = startWith('Ravi')
    w.until(() => w.room.s.players.some((p) => p.out), 1_000_000)
    const out = [a, b].find((x) => w.room.s.players.find((p) => p.pid === x.pid)!.out)!
    out.say({ t: 'out', on: false })
    expect(out.table.seats[out.you.seat!]!.out).toBe(false)
  })

  it('ignores a click meant for an earlier decision', () => {
    startWith('Ravi')
    const a = w.actor()
    const h = a.table.hand!
    const click: ClientMsg = { t: 'act', hand: h.no, turn: h.turn, kind: 'call' }
    a.say(click)
    const turn = w.room.s.hand!.turn
    a.say(click)
    a.say({ ...click, hand: 99 })
    expect(w.room.s.hand!.turn).toBe(turn)
    expect(a.oops).toEqual([])
  })

  it('a player cannot act for someone else', () => {
    const [a, b] = startWith('Ravi')
    const idle = a.you.legal ? b : a
    const before = w.room.s.hand!.turn
    idle.act('fold')
    expect(w.room.s.hand!.turn).toBe(before)
  })

  it('an illegal amount is refused and nothing changes', () => {
    startWith('Ravi')
    const a = w.actor()
    const before = JSON.stringify(w.room.s.hand)
    a.act('raise', 21)
    a.act('raise', 999_999)
    expect(a.oops).toHaveLength(2)
    expect(JSON.stringify(w.room.s.hand)).toBe(before)
  })
})

describe('chips and seats', () => {
  const bust = () => {
    const [a, b] = startWith('Ravi')
    for (let i = 0; i < 20 && !w.room.s.players.some((p) => p.stack === 0 && w.room.s.hand?.status === 'done'); i++) {
      w.until(() => !!w.actor() || w.room.s.hand?.status === 'done')
      if (w.room.s.hand?.status === 'done') {
        w.until(() => !w.room.s.hand || w.room.s.hand.status !== 'done')
        continue
      }
      const p = w.actor()
      if (p.you.legal!.canRaise) p.act('raise', p.you.legal!.maxTo)
      else p.act('call')
      w.until(() => w.room.s.hand?.status === 'done' || !!w.actor())
    }
    const loser = [a, b].find((x) => x.you.stack === 0)!
    expect(loser).toBeTruthy()
    return loser
  }

  it('a player with no chips can add a new stack and is dealt in again', () => {
    const loser = bust()
    expect(loser.you.canAdd).toBe(2000)
    const no = w.room.s.handNo
    w.run(20_000)
    expect(w.room.s.handNo).toBe(no)
    loser.say({ t: 'chips' })
    expect(loser.you.stack).toBe(2000)
    w.until(() => w.room.s.handNo > no && !!w.room.s.hand)
    expect(loser.table.scores.find((s) => s.pid === loser.pid)!.bought).toBe(4000)
  })

  it('chips asked for during a hand arrive after it', () => {
    startWith('Ravi')
    const a = w.actor()
    a.act('raise', 200)
    a.say({ t: 'chips' })
    expect(a.oops).toHaveLength(1) // nothing missing: the bet is still theirs
    w.actor().act('raise', 600)
    a.act('fold')
    w.until(() => w.room.s.handNo === 2 && !!w.room.s.hand)
    expect(w.room.s.players.find((p) => p.pid === a.pid)!.bought).toBe(2000)
    a.say({ t: 'chips' })
    expect(a.you.adding).toBe(true)
    w.actor().act('fold')
    expect(w.room.s.players.find((p) => p.pid === a.pid)!.bought).toBeGreaterThan(2000)
  })

  it('leaving mid-hand folds, frees the seat after the hand and keeps the chips', () => {
    const [a, b, c] = startWith('Ravi', 'Mina')
    const p = [a, b, c].find((x) => !x.you.legal)!
    p.say({ t: 'leave' })
    w.until(() => w.room.s.handNo === 2 && !!w.room.s.hand)
    const rec = w.room.s.players.find((x) => x.pid === p.pid)!
    expect(rec.seat).toBeNull()
    expect(rec.stack).toBeGreaterThan(0)
  })

  it('someone who leaves right after a hand stays visible until the next one, and may change their mind', () => {
    const [a, b] = startWith('Ravi', 'Mina')
    while (w.room.s.hand!.status === 'betting') w.actor().act('fold')
    b.say({ t: 'leave' })
    expect(a.table.seats.some((s) => s?.pid === b.pid)).toBe(true)
    b.say({ t: 'sit', name: 'Ravi', avatar: 'denim' })
    expect(b.you.leaving).toBe(false)
    b.say({ t: 'leave' })
    w.until(() => w.room.s.handNo === 2 && !!w.room.s.hand)
    expect(a.table.seats.some((s) => s?.pid === b.pid)).toBe(false)
    expect(a.table.seats.filter((s) => s?.inHand)).toHaveLength(2)
  })

  it('a newcomer waits for the big blind, or pays it to come in at once', () => {
    startWith('Ravi', 'Mina', 'Joel')
    const n1 = w.join('Late')
    expect(n1.table.seats[n1.you.seat!]!.waiting).toBe(true)
    expect(n1.you.owes).toBe(20)
    n1.say({ t: 'paynow', on: true })
    let dealt = 0
    for (let i = 0; i < 4 && !dealt; i++) {
      const no = w.room.s.handNo
      while (w.room.s.hand!.status === 'betting') w.actor().act('fold')
      w.until(() => w.room.s.handNo > no && !!w.room.s.hand)
      if (n1.you.cards) dealt = w.room.s.handNo
    }
    expect(dealt).toBeGreaterThan(1)
  })

  it('a removed player loses the seat and the old link to it', () => {
    const [, b] = startWith('Ravi', 'Mina')
    w.host.say({ t: 'kick', pid: b.pid! })
    expect(b.open).toBe(false)
    const again = w.connect(b.token)
    expect(again.last.you).toBeNull()
  })

  it('new blinds start with the next hand', () => {
    startWith('Ravi')
    w.host.say({ t: 'config', cfg: { ...DEFAULT_CONFIG, sb: 50, bb: 100, buyIn: 10000 } })
    expect(w.host.table).toMatchObject({ cfg: { bb: 20 }, nextCfg: { bb: 100 } })
    w.actor().act('fold')
    w.until(() => w.room.s.handNo === 2 && !!w.room.s.hand)
    expect(w.host.table.hand!.currentBet).toBe(100)
  })

  it('chips added while new stakes are waiting are counted in the new stakes', () => {
    startWith('Ravi')
    const a = w.actor()
    a.act('raise', 200)
    w.actor().act('raise', 600)
    a.act('fold')
    w.host.say({ t: 'config', cfg: { ...DEFAULT_CONFIG, buyIn: 4000 } })
    const p = w.room.s.players.find((x) => x.pid === a.pid)!
    expect(a.you.canAdd).toBe(4000 - p.stack)
    a.say({ t: 'chips' })
    expect(p.stack).toBe(4000)
  })

  it('pausing lets the hand finish and then waits', () => {
    startWith('Ravi')
    w.host.say({ t: 'pause', on: true })
    w.actor().act('fold')
    w.run(60_000)
    expect(w.room.s.handNo).toBe(1)
    w.host.say({ t: 'pause', on: false })
    w.run(5000)
    expect(w.room.s.handNo).toBe(2)
  })
})

describe('messages from browsers', () => {
  it('throws away anything malformed', () => {
    for (const bad of [
      '',
      'null',
      '[]',
      '{',
      '{"t":"nope"}',
      '{"t":"act"}',
      '{"t":"act","hand":1,"turn":1,"kind":"raise"}',
      '{"t":"act","hand":1,"turn":1,"kind":"raise","to":-1}',
      '{"t":"act","hand":1,"turn":1,"kind":"raise","to":1.5}',
      '{"t":"act","hand":1,"turn":1,"kind":"raise","to":"100"}',
      '{"t":"sit","name":"a","avatar":"<img>"}',
      '{"t":"sit","name":"a","avatar":"denim","seat":9}',
      '{"t":"hello","v":1,"token":"zz"}',
      '{"t":"config","cfg":{"sb":1,"bb":2,"buyIn":200,"turnSecs":25,"seats":6}}',
      '{"t":"pause","on":1}',
      JSON.stringify({ t: 'say', text: 'x'.repeat(3000) }),
      42,
      null,
    ])
      expect(parseClient(bad)).toBeNull()
    expect(parseClient('{"t":"act","hand":1,"turn":2,"kind":"raise","to":100,"extra":1}')).toEqual({
      t: 'act',
      hand: 1,
      turn: 2,
      kind: 'raise',
      to: 100,
    })
  })
})

describe('hidden cards', () => {
  const isUp = (m: ServerMsg): m is Up => m.t === 'up'

  /** Plays random actions for every human seat until `hands` hands are over. */
  function playRandom(hands: number, seed: number, seats = 6, comings = false) {
    w = new World({ seats }, seed)
    const rnd = seeded(seed * 7 + 1)
    const players = [w.host]
    for (let i = 1; i < seats; i++) players.push(w.join(`P${i}`))
    const watcher = w.connect()
    w.host.say({ t: 'start' })
    /** What was really dealt, taken from inside the server and never sent. */
    const truth = new Map<number, { holes: Map<string, string[]>; deck: string[] }>()
    while (w.room.s.handNo <= hands) {
      const s = w.room.s
      if (s.hand && !truth.has(s.hand.no))
        truth.set(s.hand.no, {
          holes: new Map(s.hand.players.map((p) => [s.handPids[p.seat], [...p.cards]])),
          deck: [...s.hand.deck],
        })
      // People come and go: some leave in the middle of a hand or right after winning one.
      if (comings && rnd(40) === 0) players[1 + rnd(players.length - 1)].say({ t: 'leave' })
      for (const x of players) if (x.you.seat === null && rnd(12) === 0) x.say({ t: 'sit', name: 'again', avatar: 'denim' })
      const p = w.actor()
      if (!p) {
        for (const x of players) if (x.you && x.you.stack === 0 && x.you.canAdd && !x.you.adding && rnd(2)) x.say({ t: 'chips' })
        w.until(() => true)
        const at = w.room.wakeAt()
        if (at !== null) w.run(Math.max(0, at - w.now))
        continue
      }
      const l = p.you.legal!
      const r = rnd(100)
      if (r < 2) w.now += 200_000
      if (r < 2) w.run(0)
      else if (l.canRaise && r < 25) p.act('raise', rnd(3) ? l.minTo : l.maxTo)
      else if (l.canCheck) p.act('check')
      else p.act(r < 75 ? 'call' : 'fold')
      if (s.hand?.status === 'done' && rnd(6) === 0) players[rnd(players.length)].say({ t: 'show' })
      w.now += rnd(3000)
      w.run(0)
    }
    return { players, watcher, truth }
  }

  it('over 400 random hands no browser is ever sent a card it may not see', () => {
    let checked = 0
    let revealed = 0
    for (const seed of [1, 2, 3, 4]) {
      const { players, watcher, truth } = playRandom(100, seed, 3 + seed, seed > 2)
      for (const b of [...players, watcher]) {
        /** Everything this browser has seen turned over in the current hand. */
        let faceUp = new Set<string>()
        let hand = 0
        for (const m of b.got) {
          if (!isUp(m) || !m.table.hand) continue
          const h = m.table.hand
          const t = truth.get(h.no)
          if (!t) continue
          const text = JSON.stringify({ table: m.table, you: m.you, ev: m.ev })
          if (h.no !== hand) {
            hand = h.no
            faceUp = new Set()
          }
          for (const c of [...h.board, ...m.table.seats.flatMap((s) => s?.cards ?? [])]) faceUp.add(c)
          // The written log: every card named since this hand began must be face up by now.
          let lines = m.log.filter((l) => l.k !== 'chat')
          const start = lines.findIndex((l) => l.k === 'hand' && l.text === `Hand ${h.no}`)
          if (start >= 0) lines = lines.slice(start)
          if (!m.all || start >= 0)
            for (const l of lines)
              for (const c of l.text.match(/\b[2-9TJQKA][cdhs]\b/g) ?? []) if (!faceUp.has(c)) throw new Error(`log names ${c}`)
          const mine = new Set(b.pid ? (t.holes.get(b.pid) ?? []) : [])
          for (const [, cards] of t.holes)
            for (const c of cards) {
              if (faceUp.has(c)) revealed++
              else if (!mine.has(c) && text.includes(`"${c}"`)) throw new Error(`hand ${h.no}: ${b.id} was sent ${c}`)
              checked++
            }
          for (const c of t.deck) if (!faceUp.has(c) && text.includes(`"${c}"`)) throw new Error(`coming card ${c} sent early`)
        }
      }
    }
    expect(checked).toBeGreaterThan(100_000)
    expect(revealed).toBeGreaterThan(1000)
  })

  it('cards are face up only after an all-in, a showdown or a choice to show', () => {
    const { players, truth } = playRandom(80, 9)
    void truth
    for (const b of players)
      for (const m of b.got) {
        if (!isUp(m) || !m.table.hand) continue
        const h = m.table.hand
        if (h.status === 'betting') expect(m.table.seats.every((s) => !s?.cards)).toBe(true)
        for (const s of m.table.seats) if (s?.mucked) expect(s.cards).toBeNull()
      }
  })

  it('changing every hidden card does not change one byte of what a player is sent', () => {
    let compared = 0
    for (let seed = 1; seed <= 40; seed++) {
      w = new World({ seats: 5 }, seed)
      for (let i = 1; i < 5; i++) w.join(`P${i}`)
      w.host.say({ t: 'start' })
      w.until(() => !!w.room.s.hand)
      const rnd = seeded(seed)
      for (let k = 0; k < rnd(12) && w.room.s.hand!.status === 'betting'; k++) {
        const p = w.actor()
        p.act(p.you.legal!.canCheck ? 'check' : 'call')
      }
      const h = w.room.s.hand!
      if (h.status !== 'betting') continue
      for (const p of w.room.s.players) {
        const twin: RoomState = JSON.parse(JSON.stringify(w.room.s))
        const seat = h.players.find((x) => x.seat === p.seat)!
        const known = new Set([...seat.cards, ...h.board])
        // Deal everyone else, and the rest of the deck, completely different cards.
        const others = freshDeck().filter((c) => !known.has(c))
        const mix = others.map((c, i) => [c, rnd(1e6) + i / 100] as const).sort((a, b) => a[1] - b[1]).map((x) => x[0])
        for (const q of twin.hand!.players) if (q.seat !== p.seat) q.cards = [mix.pop()!, mix.pop()!]
        twin.hand!.deck = mix.splice(0, h.deck.length)
        const real = new Room(w.room.s, () => [])
        const fake = new Room(twin, () => [])
        expect(JSON.stringify([fake.tableView(), fake.youView(twin.players.find((x) => x.pid === p.pid)!)])).toBe(
          JSON.stringify([real.tableView(), real.youView(p)]),
        )
        compared++
      }
    }
    expect(compared).toBeGreaterThan(100)
  })

  it('secrets that prove who you are go only to their owner', () => {
    const { players, watcher } = playRandom(10, 5)
    const tokens = w.room.s.players.map((p) => p.token)
    expect(new Set(tokens).size).toBe(tokens.length)
    for (const b of [...players, watcher]) {
      const text = JSON.stringify(b.got)
      for (const p of w.room.s.players) if (p.pid !== b.pid) expect(text.includes(p.token)).toBe(false)
      expect(text).not.toContain('"deck"')
    }
  })
})

describe('playing against the computer', () => {
  const solo = (bots: number, level: 'easy' | 'normal' | 'hard' = 'easy') => new World({ seats: bots + 1 }, 7, { bots, level })
  const myTurn = (w: World) => w.until(() => !!w.host.you.legal)

  it('seats the computer players at once and deals when you are ready', () => {
    const w = solo(5, 'hard')
    expect(w.host.table.seats.filter((s) => s?.bot)).toHaveLength(5)
    expect(w.host.table.solo).toBe(true)
    expect(w.host.table.level).toBe('hard')
    expect(w.host.table.hand).toBeNull()
    w.host.say({ t: 'start' })
    myTurn(w)
    expect(w.host.table.hand!.no).toBe(1)
  })

  it('has no clock while nobody waits for you, not even when you close the page', () => {
    const w = solo(3)
    w.host.say({ t: 'start' })
    myTurn(w)
    const { no, turn, turnEnds, bankEnds } = w.host.table.hand!
    expect([turnEnds, bankEnds]).toEqual([0, 0])
    w.run(45 * 60_000)
    expect([w.host.table.hand!.no, w.host.table.hand!.turn]).toEqual([no, turn])
    expect(w.host.you.legal).toBeTruthy()
    w.host.lose()
    w.run(60 * 60_000)
    const back = w.connect(w.host.token)
    expect([back.table.hand!.no, back.table.hand!.turn]).toEqual([no, turn])
    expect(back.you.legal).toBeTruthy()
  })

  it('gives you the full time again as soon as a friend joins', () => {
    const w = new World({ seats: 4 }, 7, { bots: 2, level: 'easy' })
    w.host.say({ t: 'start' })
    myTurn(w)
    w.run(20 * 60_000)
    w.join('Ravi')
    const h = w.host.table.hand!
    expect(h.turnEnds - w.now).toBeGreaterThan(20_000)
    expect(w.host.you.legal).toBeTruthy()
    w.run(120_000)
    expect(w.host.table.hand!.turn === h.turn && w.host.table.hand!.no === h.no).toBe(false)
  })

  it('hurries the rest of the hand once you have folded', () => {
    const w = solo(5, 'normal')
    w.host.say({ t: 'start' })
    let checked = 0
    for (let i = 0; i < 12 && checked < 3; i++) {
      myTurn(w)
      w.host.act('fold')
      const no = w.host.table.hand!.no
      if (w.host.table.hand!.status !== 'betting') continue
      expect(w.room.s.botAt! - w.room.s.turn!.from).toBeLessThan(400)
      checked++
      w.until(() => w.host.table.hand?.no !== no)
    }
    expect(checked).toBeGreaterThan(0)
  })

  it('goes straight to the next hand when you skip, and every chip is still there', () => {
    const w = solo(5, 'normal')
    w.host.say({ t: 'start' })
    let skipped = 0
    for (let i = 0; i < 25; i++) {
      myTurn(w)
      expect(w.host.you.canSkip).toBe(false)
      w.host.say({ t: 'skip' })
      expect(w.host.you.legal).toBeTruthy()
      w.host.act('fold')
      if (!w.host.you.canSkip) {
        w.until(() => w.host.table.hand === null || w.host.table.hand.status !== 'done')
        continue
      }
      const no = w.host.table.hand!.no
      const t = w.now
      w.host.say({ t: 'skip' })
      expect(w.host.last.all).toBe(true)
      expect(w.host.table.hand!.status).toBe('done')
      expect(w.host.table.scores.reduce((n, x) => n + x.chips, 0)).toBe(w.host.table.scores.reduce((n, x) => n + x.bought, 0))
      w.until(() => (w.host.table.hand?.no ?? 0) > no)
      expect(w.now - t).toBeLessThan(1500)
      skipped++
    }
    expect(skipped).toBeGreaterThan(10)
  })

  it('never lets you skip while a friend is at the table', () => {
    const w = new World({ seats: 5 }, 7, { bots: 3, level: 'normal' })
    w.join('Ravi')
    w.host.say({ t: 'start' })
    for (let i = 0; i < 6; i++) {
      w.until(() => !!w.host.you.legal)
      w.host.act('fold')
      expect(w.host.you.canSkip).toBe(false)
      const no = w.host.table.hand!.no
      w.host.say({ t: 'skip' })
      expect(w.host.table.hand!.no).toBe(no)
      w.until(() => (w.host.table.hand?.no ?? 0) > no)
    }
  })

  it('lets only the host change the level', () => {
    const w = new World({ seats: 4 }, 7, { bots: 2, level: 'easy' })
    const b = w.join('Ravi')
    b.say({ t: 'level', level: 'hard' })
    expect(w.host.table.level).toBe('easy')
    w.host.say({ t: 'level', level: 'hard' })
    expect(w.host.table.level).toBe('hard')
    expect(parseClient('{"t":"level","level":"cheater"}')).toBeNull()
    expect([checkSolo({ bots: 6, level: 'easy' }, 6), checkSolo({ bots: 0, level: 'easy' }, 6), checkSolo({ bots: 2, level: 'x' }, 6)]).toEqual([null, null, null])
  })
})

describe('characters', () => {
  it('never seats two people who look the same', () => {
    const w = new World({ seats: 9 })
    for (let i = 0; i < 4; i++) w.join(`Friend ${i}`)
    for (let i = 0; i < 4; i++) w.host.say({ t: 'bot' })
    const looks = () => w.host.table.seats.flatMap((s) => (s ? [s.avatar] : []))
    expect(looks()).toHaveLength(9)
    expect(new Set(looks()).size).toBe(9)
  })
  it('lets you keep the character you chose when it is free', () => {
    const w = new World()
    w.join('Ravi')
    expect(w.host.table.seats.map((s) => s?.avatar).filter(Boolean)).toEqual(['violet', 'knit'])
  })
})

describe('long games', () => {
  it('computer players play 1,500 hands with people coming, going and sleeping servers', () => {
    w = new World({ seats: 6, turnSecs: 15 }, 77)
    for (let i = 0; i < 4; i++) w.host.say({ t: 'bot' })
    w.host.say({ t: 'start' })
    const rnd = seeded(8)
    let guest: Browser | null = null
    while (w.room.s.handNo < 1500) {
      const r = rnd(200)
      if (r === 0) w.reload()
      else if (r === 1 && !guest) guest = w.join('Guest')
      else if (r === 2 && guest) {
        const t: string | undefined = guest.token
        guest.lose()
        guest = rnd(2) ? w.connect(t) : null
      } else if (r === 3 && guest) {
        guest.say({ t: 'leave' })
        guest.lose()
        guest = null
      } else if (r === 4) w.host.say({ t: 'out', on: rnd(2) === 0 })
      const p = w.actor()
      if (p) {
        const l = p.you.legal!
        if (rnd(20) === 0 && l.canRaise) p.act('raise', l.maxTo)
        else p.act(l.canCheck ? 'check' : rnd(2) ? 'call' : 'fold')
      } else {
        if (w.host.you.stack === 0 && w.host.you.canAdd) w.host.say({ t: 'chips' })
        if (guest?.last.you?.stack === 0 && guest.you.canAdd) guest.say({ t: 'chips' })
        const at = w.room.wakeAt()!
        w.now = Math.max(w.now, at)
        w.room.tick(w.now)
        w.check()
      }
      for (const c of w.conns) c.got.splice(0, Math.max(0, c.got.length - 5))
      if (w.room.s.players.length > 50) w.room.s.players = w.room.s.players.filter((x) => x.seat !== null)
    }
    const s = w.room.s
    expect(s.players.some((p) => p.bot && p.won > 100)).toBe(true)
    expect(JSON.stringify(s).length).toBeLessThan(60_000)
  })
})
