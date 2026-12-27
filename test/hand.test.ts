import { describe, expect, it } from 'vitest'
import { chipsInHand, IllegalAction, leaveHand, legalFor, showCards, startHand, stepRunout, type HandState } from '../shared/hand'
import { buildPots, splitPot } from '../shared/pots'
import { Game, seeded, stack } from './helpers'

const four = (s = [10000, 10000, 10000, 10000]) => s.map((x, seat) => ({ seat, stack: x }))
const runout = (g: Game) => {
  while (g.hand.status === 'runout') g.log.push(...stepRunout(g.hand))
}

describe('blinds and turn order', () => {
  it('starts left of the big blind, then left of the button', () => {
    const g = new Game({ players: four() })
    expect(g.p(1).bet).toBe(50)
    expect(g.p(2).bet).toBe(100)
    g.do(3, 'call')
    g.do(0, 'call')
    g.do(1, 'call')
    // The big blind has not acted yet, so gets the option.
    expect(legalFor(g.hand, 2)).toMatchObject({ canCheck: true, canRaise: true, minTo: 200 })
    g.do(2, 'check')
    expect(g.hand.street).toBe('flop')
    expect(g.hand.toAct).toBe(1)
  })

  it('between two players the button posts the small blind and acts first, then last', () => {
    const g = new Game({ button: 0, sbSeat: 0, bbSeat: 1, players: four().slice(0, 2) })
    expect(g.p(0).bet).toBe(50)
    expect(g.hand.toAct).toBe(0)
    g.do(0, 'call')
    g.do(1, 'check')
    expect(g.hand.toAct).toBe(1)
  })

  it('deals one card at a time starting left of the button', () => {
    const g = new Game({ players: four(), deck: stack(['2c 2d', '3c 3d', '4c 4d', '5c 5d']) })
    expect(g.p(1).cards).toEqual(['2c', '2d'])
    expect(g.p(0).cards).toEqual(['5c', '5d'])
  })

  it('burns a card before the flop, the turn and the river', () => {
    const g = new Game({ button: 0, sbSeat: 0, bbSeat: 1, players: four().slice(0, 2) })
    const deck = [...g.hand.deck]
    g.do(0, 'call')
    g.do(1, 'check')
    g.do(1, 'check')
    g.do(0, 'check')
    g.do(1, 'check')
    g.do(0, 'check')
    expect(g.hand.board).toEqual([deck[1], deck[2], deck[3], deck[5], deck[7]])
  })

  it('a missing small blind is simply not posted', () => {
    const g = new Game({ sbSeat: null, players: four() })
    expect(g.hand.players.reduce((n, p) => n + p.bet, 0)).toBe(100)
    g.do(3, 'fold')
    g.do(0, 'fold')
    g.do(1, 'call')
    expect(g.p(1).bet).toBe(100)
  })

  it('a returning player posts live and dead chips, and only the live ones count as a bet', () => {
    const g = new Game({ players: [...four().slice(0, 3), { seat: 3, stack: 10000, post: 100, dead: 50 }] })
    expect(g.p(3)).toMatchObject({ bet: 100, dead: 50, stack: 9850 })
    expect(legalFor(g.hand, 3)).toMatchObject({ canCheck: true, canRaise: true })
    g.do(3, 'check')
    g.do(0, 'fold')
    g.do(1, 'fold')
    g.do(2, 'check')
    expect(buildPots(g.hand.players)).toEqual([{ amount: 300, eligible: [2, 3] }])
  })
})

describe('betting rules', () => {
  it('a raise must be at least as big as the last one', () => {
    const g = new Game({ players: four() })
    expect(() => g.do(3, 'raise', 199)).toThrow(IllegalAction)
    g.do(3, 'raise', 300) // a raise of 200
    expect(legalFor(g.hand, 0)!.minTo).toBe(500)
    expect(() => g.do(0, 'raise', 499)).toThrow(/smallest/)
    g.do(0, 'raise', 900) // a raise of 600
    expect(legalFor(g.hand, 1)!.minTo).toBe(1500)
  })

  it('the first bet after the flop must be at least the big blind', () => {
    const g = new Game({ button: 0, sbSeat: 0, bbSeat: 1, players: four().slice(0, 2) })
    g.do(0, 'call')
    g.do(1, 'check')
    expect(() => g.do(1, 'raise', 99)).toThrow(IllegalAction)
    g.do(1, 'raise', 100)
    expect(legalFor(g.hand, 0)!.minTo).toBe(200)
  })

  it('refuses impossible actions and leaves the hand unchanged', () => {
    const g = new Game({ players: four() })
    const before = JSON.stringify(g.hand)
    for (const bad of [
      () => g.do(3, 'check'),
      () => g.do(3, 'raise', 10001),
      () => g.do(3, 'raise', -5),
      () => g.do(3, 'raise', 250.5),
      () => g.do(3, 'raise', NaN),
      () => g.do(3, 'raise'),
    ])
      expect(bad).toThrow(IllegalAction)
    expect(legalFor(g.hand, 1)).toBeNull()
    expect(JSON.stringify(g.hand)).toBe(before)
  })

  it('a short all-in does not let players who already acted raise again', () => {
    const g = new Game({ players: four([10000, 450, 10000, 10000]) })
    g.do(3, 'raise', 300)
    g.do(0, 'call')
    g.do(1, 'raise', 450) // all in: 150 more, less than the full 200
    // The big blind has not acted yet and may raise, by at least the last full raise.
    expect(legalFor(g.hand, 2)).toMatchObject({ canRaise: true, minTo: 650 })
    g.do(2, 'call')
    expect(legalFor(g.hand, 3)).toMatchObject({ toCall: 150, canRaise: false })
    expect(() => g.do(3, 'raise', 1000)).toThrow(/only call or fold/)
    g.do(3, 'call')
    g.do(0, 'call')
    expect(g.hand.street).toBe('flop')
  })

  it('several short all-ins that add up to a full raise do reopen the betting', () => {
    // Bet 300, then all-ins to 500 and 650: the first player now faces 350, a full raise.
    const g = new Game({
      button: 4,
      sbSeat: 0,
      bbSeat: 1,
      players: [10000, 600, 750, 10000, 10000].map((s, seat) => ({ seat, stack: s })),
    })
    g.do(2, 'call')
    g.do(3, 'call')
    g.do(4, 'call')
    g.do(0, 'call')
    g.do(1, 'check')
    g.do(0, 'raise', 300)
    g.do(1, 'raise', 500)
    g.do(2, 'raise', 650)
    g.do(3, 'call')
    g.do(4, 'fold')
    expect(legalFor(g.hand, 0)).toMatchObject({ toCall: 350, canRaise: true, minTo: 950 })
    g.do(0, 'call')
    // Seat 3 called 650, nothing new for it to answer.
    expect(g.hand.street).toBe('turn')
  })

  it('a player who checked may only call or fold against an all-in below the smallest bet', () => {
    const g = new Game({ players: four([10000, 10000, 10000, 160]) })
    g.do(3, 'call')
    g.do(0, 'call')
    g.do(1, 'call')
    g.do(2, 'check')
    g.do(1, 'check')
    g.do(2, 'check')
    g.do(3, 'raise', 60)
    expect(legalFor(g.hand, 0)).toMatchObject({ canRaise: true, minTo: 160 })
    g.do(0, 'call')
    expect(legalFor(g.hand, 1)).toMatchObject({ toCall: 60, canRaise: false })
  })

  it('nobody can raise when every rival is already all in', () => {
    const g = new Game({ button: 0, sbSeat: 0, bbSeat: 1, players: [{ seat: 0, stack: 10000 }, { seat: 1, stack: 1000 }] })
    g.do(0, 'raise', 300)
    g.do(1, 'raise', 1000)
    expect(legalFor(g.hand, 0)).toMatchObject({ toCall: 700, canRaise: false })
  })

  it('everyone must still call a full big blind when the big blind is short', () => {
    const g = new Game({ players: four([10000, 10000, 60, 10000]) })
    expect(legalFor(g.hand, 3)).toMatchObject({ toCall: 100, minTo: 200 })
    g.do(3, 'fold')
    g.do(0, 'fold')
    // Only the short big blind is left, so matching the 60 is enough.
    expect(legalFor(g.hand, 1)).toMatchObject({ toCall: 10, canRaise: false })
    g.do(1, 'call')
    expect(g.hand.status).toBe('runout')
    expect(buildPots(g.hand.players)[0].amount).toBe(120)
  })

  it('skips a big blind that already covers a short all-in small blind', () => {
    const g = new Game({ button: 0, sbSeat: 0, bbSeat: 1, players: [{ seat: 0, stack: 30 }, { seat: 1, stack: 5000 }] })
    expect(g.hand.status).toBe('runout')
    expect(g.p(1).stack).toBe(5000 - 30)
    expect(g.log.find((e) => e.e === 'refund')).toMatchObject({ seat: 1, amount: 70 })
  })
})

describe('ending a hand', () => {
  it('gives the pot to the last player without showing any cards', () => {
    const g = new Game({ players: four() })
    g.do(3, 'raise', 400)
    g.do(0, 'fold')
    g.do(1, 'fold')
    g.do(2, 'fold')
    expect(g.hand.status).toBe('done')
    expect(g.stacks()).toEqual({ 0: 10000, 1: 9950, 2: 9900, 3: 10150 })
    expect(g.log.some((e) => e.e === 'reveal')).toBe(false)
    expect(g.log.find((e) => e.e === 'refund')).toMatchObject({ seat: 3, amount: 300 })
    // The winner may choose to show, once.
    expect(showCards(g.hand, 3)).toHaveLength(1)
    expect(showCards(g.hand, 3)).toHaveLength(0)
  })

  it('splits three side pots between the right players', () => {
    const g = new Game({
      players: four([500, 1000, 2000, 5000]),
      // Deal order is seat 1, 2, 3, 0. Best hand has the shortest stack, and so on down.
      deck: stack(['Kc Kd', 'Qc Qd', '7h 2s', 'Ac Ad'], '3s 4d 9h Jc 8s'),
    })
    g.do(3, 'raise', 5000)
    g.do(0, 'call')
    g.do(1, 'call')
    g.do(2, 'call')
    expect(g.hand.status).toBe('runout')
    // Nobody can match the last 3000, so it goes back before the pots are made.
    expect(g.log.find((e) => e.e === 'refund')).toMatchObject({ seat: 3, amount: 3000 })
    expect(buildPots(g.hand.players)).toEqual([
      { amount: 2000, eligible: [1, 2, 3, 0] },
      { amount: 1500, eligible: [1, 2, 3] },
      { amount: 2000, eligible: [2, 3] },
    ])
    runout(g)
    expect(g.stacks()).toEqual({ 0: 2000, 1: 1500, 2: 2000, 3: 3000 })
    expect(g.hand.awards.map((a) => a.pot)).toEqual([2, 1, 0])
  })

  it('all-in hands are turned face up before the rest of the board is dealt', () => {
    const g = new Game({ button: 0, sbSeat: 0, bbSeat: 1, players: four([1000, 1000]).slice(0, 2) })
    g.do(0, 'raise', 1000)
    g.do(1, 'call')
    expect(g.hand.status).toBe('runout')
    expect(g.hand.board).toEqual([])
    expect(g.log.filter((e) => e.e === 'reveal')).toHaveLength(2)
    g.log.push(...stepRunout(g.hand))
    expect(g.hand.board).toHaveLength(3)
    runout(g)
    expect(g.hand.board).toHaveLength(5)
    expect(g.hand.status).toBe('done')
  })

  it('splits a tie and gives the odd chip to the first winner left of the button', () => {
    const g = new Game({
      sb: 25,
      bb: 50,
      players: four().slice(0, 3),
      // Seats 1 and 2 play the board and tie; seat 0 folds after putting in 75.
      deck: stack(['2c 3d', '2d 3c', '9c 9d'], 'As Ks Qs Js Ts'),
    })
    g.do(0, 'raise', 125)
    g.do(1, 'call')
    g.do(2, 'call')
    g.do(1, 'raise', 51)
    g.do(2, 'call')
    g.do(0, 'fold')
    for (let i = 0; i < 2; i++) {
      g.do(1, 'check')
      g.do(2, 'check')
    }
    // 125 x 3 + 51 x 2 = 477, which cannot be halved.
    expect(g.hand.awards[0]).toMatchObject({
      amount: 477,
      hand: 'Royal flush',
      winners: [
        { seat: 1, amount: 239 },
        { seat: 2, amount: 238 },
      ],
    })
  })

  it('the last player to bet on the river shows first and beaten hands stay hidden', () => {
    const g = new Game({
      players: four().slice(0, 3),
      deck: stack(['Kc Kd', 'Ac Ad', '5c 5d'], '2s 7d 9h Jc 3s'),
    })
    g.do(0, 'call')
    g.do(1, 'call')
    g.do(2, 'check')
    for (let i = 0; i < 2; i++) {
      g.do(1, 'check')
      g.do(2, 'check')
      g.do(0, 'check')
    }
    g.do(1, 'check')
    g.do(2, 'raise', 200)
    g.do(0, 'call')
    g.do(1, 'call')
    const order = g.log.filter((e) => e.e === 'reveal' || e.e === 'muck').map((e) => [e.e, (e as { seat: number }).seat])
    expect(order).toEqual([
      ['reveal', 2],
      ['muck', 0],
      ['muck', 1],
    ])
    expect(g.p(1).shown).toBe(false)
  })

  it('with no river bet the first player left of the button shows first', () => {
    const g = new Game({
      players: four().slice(0, 3),
      deck: stack(['5c 5d', 'Kc Kd', 'Ac Ad'], '2s 7d 9h Jc 3s'),
    })
    g.do(0, 'call')
    g.do(1, 'call')
    g.do(2, 'check')
    for (let i = 0; i < 3; i++) {
      g.do(1, 'check')
      g.do(2, 'check')
      g.do(0, 'check')
    }
    const order = g.log.filter((e) => e.e === 'reveal').map((e) => (e as { seat: number }).seat)
    expect(order).toEqual([1, 2, 0])
  })
})

describe('leaving in the middle of a hand', () => {
  it('folds out of turn without taking the turn from anyone', () => {
    const g = new Game({ players: four() })
    leaveHand(g.hand, 1)
    expect(g.hand.toAct).toBe(3)
    g.do(3, 'call')
    g.do(0, 'call')
    g.do(2, 'check')
    expect(g.hand.street).toBe('flop')
    expect(buildPots(g.hand.players)[0].amount).toBe(350)
  })

  it('passes the turn on when the player to act leaves', () => {
    const g = new Game({ players: four() })
    leaveHand(g.hand, 3)
    expect(g.hand.toAct).toBe(0)
  })

  it('wins the pot for the last player left', () => {
    const g = new Game({ button: 0, sbSeat: 0, bbSeat: 1, players: four().slice(0, 2) })
    leaveHand(g.hand, 1)
    expect(g.hand.status).toBe('done')
    expect(g.stacks()).toEqual({ 0: 10100, 1: 9900 })
  })

  it('keeps the whole bet of someone who raised and then left', () => {
    const g = new Game({ players: four([10000, 10000, 400, 10000]) })
    g.do(3, 'raise', 1000)
    g.do(0, 'call')
    leaveHand(g.hand, 3)
    g.do(1, 'fold')
    g.do(2, 'call') // all in for 400
    expect(g.hand.status).toBe('runout')
    const pots = buildPots(g.hand.players)
    expect(pots.reduce((n, p) => n + p.amount, 0)).toBe(1000 + 1000 + 50 + 400)
    runout(g)
    expect(Object.values(g.stacks()).reduce((a, b) => a + b)).toBe(30400)
  })

  it('leaves an all-in player in the hand', () => {
    const g = new Game({ players: four([10000, 10000, 10000, 500]) })
    g.do(3, 'raise', 500)
    expect(leaveHand(g.hand, 3)).toEqual([])
    expect(g.p(3).folded).toBe(false)
  })
})

describe('pots', () => {
  /** Reference method: build the pots one single chip at a time. */
  const chipByChip = (ps: { seat: number; total: number; dead: number; folded: boolean }[]) => {
    const live = ps.filter((p) => !p.folded)
    const pots = new Map<string, number>()
    let lastKey = ''
    for (let level = 1; level <= Math.max(...ps.map((p) => p.total)); level++) {
      const key = live.filter((p) => p.total >= level).map((p) => p.seat).join() || lastKey
      pots.set(key, (pots.get(key) ?? 0) + ps.filter((p) => p.total >= level).length)
      lastKey = key
    }
    const dead = ps.reduce((n, p) => n + p.dead, 0)
    if (dead) {
      const all = live.map((p) => p.seat).join()
      pots.set(all, (pots.get(all) ?? 0) + dead)
    }
    return Object.fromEntries(pots)
  }

  it('matches the chip-by-chip method in 5,000 random cases', () => {
    const rnd = seeded(5)
    for (let i = 0; i < 5000; i++) {
      const ps = Array.from({ length: 2 + rnd(8) }, (_, seat) => ({
        seat,
        total: 1 + rnd(30),
        dead: rnd(5) === 0 ? rnd(6) : 0,
        folded: rnd(3) === 0,
      }))
      if (ps.every((p) => p.folded)) ps[0].folded = false
      const got = Object.fromEntries(buildPots(ps).map((p) => [p.eligible.join(), p.amount]))
      expect(got).toEqual(chipByChip(ps))
    }
  })

  it('splits evenly with at most one chip of difference', () => {
    expect([...splitPot(100, [4, 1, 2]).entries()]).toEqual([
      [4, 34],
      [1, 33],
      [2, 33],
    ])
  })
})

describe('random hands', () => {
  it('30,000 random hands: chips never change in number and every hand ends', () => {
    const rnd = seeded(2026)
    const seen = { sidePots: 0, splits: 0, runouts: 0, folds: 0, showdowns: 0 }
    for (let i = 0; i < 30_000; i++) {
      const count = 2 + rnd(8)
      const players = Array.from({ length: count }, (_, seat) => ({
        seat,
        stack: 1 + rnd(rnd(3) === 0 ? 150 : 5000),
        ...(rnd(12) === 0 ? { post: 100 } : {}),
        ...(rnd(12) === 0 ? { dead: 50 } : {}),
      }))
      const total = players.reduce((n, p) => n + p.stack, 0)
      const button = rnd(count)
      const sb = count === 2 ? button : (button + 1) % count
      const { hand } = startHand({
        no: i,
        sb: 50,
        bb: 100,
        button,
        sbSeat: count > 2 && rnd(10) === 0 ? null : sb,
        bbSeat: (sb + 1) % count,
        players,
        rnd,
      })
      play(hand, rnd, total)
      if (hand.awards.length > 1) seen.sidePots++
      if (hand.awards.some((a) => a.winners.length > 1)) seen.splits++
      if (hand.showdown) seen.showdowns++
      else seen.folds++
    }
    // Make sure the random games really visited the interesting situations.
    expect(seen.sidePots).toBeGreaterThan(2000)
    expect(seen.splits).toBeGreaterThan(300)
    expect(seen.showdowns).toBeGreaterThan(5000)
    expect(seen.folds).toBeGreaterThan(2000)
  })

  function play(h: HandState, rnd: (n: number) => number, total: number) {
    let steps = 0
    const cards = new Set([...h.deck, ...h.players.flatMap((p) => p.cards)])
    expect(cards.size).toBe(52)
    while (h.status !== 'done') {
      if (++steps > 400) throw new Error('hand does not end')
      expect(chipsInHand(h)).toBe(total)
      for (const p of h.players) if (p.stack < 0 || p.bet < 0) throw new Error('negative chips')
      if (h.status === 'runout') {
        stepRunout(h)
        continue
      }
      const seat = h.toAct!
      const l = legalFor(h, seat)!
      if (rnd(60) === 0) {
        leaveHand(h, h.players[rnd(h.players.length)].seat)
        continue
      }
      const g = { hand: h }
      const r = rnd(100)
      const kind = l.canRaise && r < 30 ? 'raise' : l.canCheck ? 'check' : r < 78 ? 'call' : 'fold'
      const to = kind === 'raise' ? (rnd(4) === 0 ? l.maxTo : l.minTo + rnd(Math.min(l.maxTo - l.minTo, 400) + 1)) : undefined
      Game.prototype.do.call({ ...g, log: [] } as never, seat, kind, to)
    }
    expect(h.players.reduce((n, p) => n + p.stack, 0)).toBe(total)
    expect(chipsInHand(h)).toBe(total)
    if (h.showdown) expect(h.board).toHaveLength(5)
    for (const a of h.awards) expect(a.winners.reduce((n, w) => n + w.amount, 0)).toBe(a.amount)
  }
})
