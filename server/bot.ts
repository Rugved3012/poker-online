import { freshDeck, rankOf, type Card, type RandomInt } from '../shared/cards'
import type { Level } from '../shared/config'
import type { Action } from '../shared/hand'
import type { TableView, You } from '../shared/protocol'
import { rankHand } from '../shared/rank'

/**
 * Computer players. A computer player is handed exactly what a person in that seat would see: the
 * public table and its own two cards. It has no way to look at the deck or at other hands. The levels
 * differ only in how well that is used.
 */

/** How long a computer player takes. Once every person has folded, the rest of the hand goes quickly. */
export const thinkingMs = (rnd: RandomInt, watched = true) => (watched ? 650 + rnd(1150) : 120 + rnd(160))

/** Share of the pot this hand wins on average against random hands, from 0 to 1. */
export function equity(hole: readonly Card[], board: readonly Card[], rivals: number, rnd: RandomInt, rounds = 160): number {
  const known = new Set([...hole, ...board])
  const rest = freshDeck().filter((c) => !known.has(c))
  let won = 0
  for (let i = 0; i < rounds; i++) {
    const need = 5 - board.length + rivals * 2
    for (let k = 0; k < need; k++) {
      const j = k + rnd(rest.length - k)
      const t = rest[k]
      rest[k] = rest[j]
      rest[j] = t
    }
    const full = [...board, ...rest.slice(0, 5 - board.length)]
    let at = 5 - board.length
    const mine = rankHand([...hole, ...full]).score
    let ties = 1
    let lost = false
    for (let r = 0; r < rivals && !lost; r++, at += 2) {
      const theirs = rankHand([rest[at], rest[at + 1], ...full]).score
      if (theirs > mine) lost = true
      else if (theirs === mine) ties++
    }
    if (!lost) won += 1 / ties
  }
  return won / rounds
}

export function chooseAction(table: TableView, you: You, rnd: RandomInt, level: Level = 'normal'): Action {
  return level === 'hard' ? hard(table, you, rnd) : level === 'easy' ? easy(table, you, rnd) : normal(table, you, rnd)
}

/** Turns a wished total into one that is allowed, in whole small blinds, and goes all in when little is left over. */
function raise(table: TableView, you: You, want: number): Action {
  const legal = you.legal!
  const unit = Math.max(1, table.cfg.sb)
  let to = Math.max(legal.minTo, Math.round(want / unit) * unit)
  if (to >= legal.maxTo * 0.75) to = legal.maxTo
  return { kind: 'raise', to: Math.min(to, legal.maxTo) }
}

/** A cheerful beginner: likes to see every card, hardly ever raises, and misjudges hands. */
function easy(table: TableView, you: You, rnd: RandomInt): Action {
  const h = table.hand!
  const legal = you.legal!
  const rivals = table.seats.filter((s) => s && s.inHand && !s.folded && s.pid !== you.pid).length
  const guess = equity(you.cards!, h.board, Math.max(1, rivals), rnd, 40) + (rnd(25) - 12) / 100
  const edge = guess * (rivals + 1)
  const luck = rnd(100) / 100
  const pot = h.total
  const small = h.currentBet + Math.round((pot + legal.toCall) * (0.25 + rnd(25) / 100))
  if (legal.canCheck) return legal.canRaise && (edge > 1.7 ? luck < 0.35 : luck < 0.03) ? raise(table, you, small) : { kind: 'check' }
  if (legal.canRaise && edge > 2 && luck < 0.25) return raise(table, you, small)
  const big = legal.toCall / Math.max(1, pot - legal.toCall)
  const patience = h.street === 'preflop' ? (legal.toCall <= table.cfg.bb ? 0.9 : 0.45) : big > 0.8 ? 0.16 : 0.36
  return edge > (big > 0.8 ? 1.0 : 0.72) || luck < patience ? { kind: 'call' } : { kind: 'fold' }
}

/* ---------- The strong player ---------- */

/** Bill Chen's points for two starting cards. Good enough to put all 1,326 of them in order. */
function points(a: Card, b: Card): number {
  const [hi, lo] = [rankOf(a), rankOf(b)].sort((x, y) => y - x)
  const worth = (r: number) => (r === 14 ? 10 : r === 13 ? 8 : r === 12 ? 7 : r === 11 ? 6 : r / 2)
  if (hi === lo) return Math.max(5, worth(hi) * 2) + hi / 100
  const gap = hi - lo - 1
  return worth(hi) + (a[1] === b[1] ? 2 : 0) - [0, 1, 2, 4][Math.min(gap, 3)] - (gap > 3 ? 1 : 0) + (gap < 2 && hi < 12 ? 1 : 0) + lo / 100
}
/** Every pair of starting cards, best first. Worked out once, when the server starts. */
const order: number[] = freshDeck()
  .flatMap((x, i, deck) => deck.slice(i + 1).map((y) => points(x, y)))
  .sort((x, y) => y - x)
/** Where two starting cards stand among all others: 0 is a pair of aces, 1 the worst hand there is. */
export function standing(a: Card, b: Card): number {
  const p = points(a, b)
  let lo = 0
  let hi = order.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (order[mid] > p) lo = mid + 1
    else hi = mid
  }
  return lo / order.length
}

interface Rival {
  /** The share of starting hands this player would have come this far with. */
  top: number
  /** Has bet or raised in this round, which usually means something. */
  keen: boolean
}

/** Like `equity`, but against the hands these players are likely to hold rather than any hand. */
function against(hole: readonly Card[], board: readonly Card[], rivals: Rival[], rnd: RandomInt, rounds: number): number {
  const known = new Set([...hole, ...board])
  const rest = freshDeck().filter((c) => !known.has(c))
  const swap = (i: number, j: number) => ([rest[i], rest[j]] = [rest[j], rest[i]])
  let won = 0
  for (let n = 0; n < rounds; n++) {
    let at = 0
    const draw = (top: number) => {
      for (let tries = 0; tries < 9; tries++) {
        swap(at, at + rnd(rest.length - at))
        swap(at + 1, at + 1 + rnd(rest.length - at - 1))
        if (top >= 1 || standing(rest[at], rest[at + 1]) <= top) break
      }
    }
    const hands: Card[][] = []
    for (const r of rivals) {
      draw(r.top)
      if (r.keen && board.length >= 3 && rnd(100) < 72) {
        // Of two hands this player could hold, a bet is made more often with the better one.
        const first = [rest[at], rest[at + 1]]
        draw(r.top)
        const second = [rest[at], rest[at + 1]]
        if (!second.some((c) => first.includes(c)) && rankHand([...first, ...board]).score > rankHand([...second, ...board]).score) {
          swap(at, rest.indexOf(first[0]))
          swap(at + 1, rest.indexOf(first[1]))
        }
      }
      hands.push([rest[at], rest[at + 1]])
      at += 2
    }
    const full = [...board]
    while (full.length < 5) {
      swap(at, at + rnd(rest.length - at))
      full.push(rest[at++])
    }
    const mine = rankHand([...hole, ...full]).score
    let ties = 1
    let lost = false
    for (const x of hands) {
      const theirs = rankHand([...x, ...full]).score
      if (theirs > mine) {
        lost = true
        break
      }
      if (theirs === mine) ties++
    }
    if (!lost) won += 1 / ties
  }
  return won / rounds
}

const within = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Knows position, prices and pressure: plays fewer hands, bets the good ones and bluffs at the right moments. */
function hard(table: TableView, you: You, rnd: RandomInt): Action {
  const h = table.hand!
  const legal = you.legal!
  const bb = table.cfg.bb
  const me = table.seats[you.seat!]!
  const live = table.seats.filter((s): s is NonNullable<typeof s> => !!s && s.inHand && !s.folded && s.pid !== you.pid)
  const dealt = table.seats.filter((s) => s?.inHand).length
  const n = Math.max(1, live.length)
  const luck = rnd(1000) / 1000
  const pot = h.total
  const size = table.seats.length
  const last = h.street === 'preflop' ? h.bbSeat : h.button
  const far = (seat: number) => (seat - me.seat + size) % size || size
  /** How many still decide after this player in this round. */
  const behind = live.filter((s) => !s.allIn && far(s.seat) <= far(last)).length
  const stack = you.stack
  const to = (share: number) => raise(table, you, h.currentBet + (pot + legal.toCall) * share)
  const stay: Action = legal.canCheck ? { kind: 'check' } : { kind: 'fold' }

  const cur = h.currentBet / bb
  const gathered = pot - table.seats.reduce((sum, s) => sum + (s?.bet ?? 0), 0)
  const each = gathered / bb / (n + 1)
  const rivals = live.map((s): Rival => {
    const keen = s.said === 'bet' || s.said === 'raise' || s.said === 'allin'
    if (h.street !== 'preflop') return { top: each <= 1.4 ? 0.85 : within(0.95 / each ** 0.75, 0.12, 0.85), keen }
    const paid = s.bet / bb
    return { top: paid > 1 ? within(1.02 / paid, 0.075, 0.42) * (keen ? 1 : 1.35) : s.said === 'call' ? 0.75 : 1, keen }
  })
  const rounds = n > 5 ? 90 : n > 2 ? 140 : 220

  if (h.street === 'preflop') {
    const p = standing(you.cards![0], you.cards![1])
    const short = (stack + me.bet) / bb <= 11
    const few = dealt === 2 ? 2.4 : dealt === 3 ? 1.6 : dealt === 4 ? 1.2 : 1
    if (cur <= 1) {
      const callers = live.filter((s) => s.said === 'call').length
      const open = (dealt === 2 ? 0.82 : [0.5, 0.55, 0.48, 0.31, 0.24, 0.19, 0.16, 0.14, 0.13][behind]) * (callers ? 0.62 : 1)
      if (legal.canRaise && p < open) return short && p < open * 0.8 ? raise(table, you, legal.maxTo) : raise(table, you, bb * (callers ? 3.4 + callers : 2.5))
      if (legal.canCheck) return stay
      return p < Math.min(0.62, open * (callers ? 2.1 : 1.15)) && legal.toCall <= bb ? { kind: 'call' } : stay
    }
    const price = legal.toCall / (pot + legal.toCall)
    if (legal.toCall > stack * 0.33) return against(you.cards!, [], rivals, rnd, rounds) > price + 0.025 ? (legal.canRaise && p < 0.05 ? raise(table, you, legal.maxTo) : { kind: 'call' }) : stay
    const value = (cur < 5 ? 0.055 : cur < 12 ? 0.028 : 0.016) * few
    if (legal.canRaise && (p < value || (cur < 5 && behind <= 2 && p > 0.1 && p < 0.28 && luck < 0.14))) return short ? raise(table, you, legal.maxTo) : raise(table, you, h.currentBet * 3)
    const wide = (cur <= 3.2 ? 0.21 : cur <= 5 ? 0.14 : cur <= 12 ? 0.07 : 0.035) * few * (me.seat === h.bbSeat ? 1.7 : 1)
    return p < wide ? { kind: 'call' } : stay
  }

  const eq = against(you.cards!, h.board, rivals, rnd, rounds)
  const river = h.street === 'river'
  if (legal.canCheck) {
    if (!legal.canRaise) return stay
    const good = n === 1 ? 0.57 : n === 2 ? 0.48 : 0.4
    if (eq > good) {
      if (eq > 0.92 && !river && luck < 0.15) return stay
      return luck < 0.86 ? to(river ? (eq > 0.82 ? 0.78 : 0.5) : 0.5 + rnd(25) / 100) : stay
    }
    // With nothing worth showing, a bet can still win the pot when few are left to believe it.
    const nerve = n === 1 ? (behind ? 0.2 : 0.34) : n === 2 ? 0.1 : 0
    return eq < 0.42 && luck < nerve * (river ? 0.75 : 1) ? to(0.5 + rnd(20) / 100) : stay
  }
  const price = legal.toCall / (pot + legal.toCall)
  if (legal.canRaise && (eq > 0.84 || (eq > 0.72 && !river && luck < 0.6) || (!river && n === 1 && eq > 0.3 && eq < 0.48 && luck < 0.1))) return to(0.75 + rnd(25) / 100)
  const needed = price + 0.015 + (behind ? 0.03 : 0) + (river ? 0.01 : -0.015)
  return eq > needed ? { kind: 'call' } : stay
}

/** The usual opponent: sensible, a little predictable. */
function normal(table: TableView, you: You, rnd: RandomInt): Action {
  const h = table.hand!
  const legal = you.legal!
  const rivals = table.seats.filter((s) => s && s.inHand && !s.folded && s.pid !== you.pid).length
  const eq = equity(you.cards!, h.board, Math.max(1, rivals), rnd)
  /** 1 means exactly an average hand for this many players. */
  const edge = eq * (rivals + 1)
  const luck = rnd(100) / 100
  const pot = h.total

  const raiseTo = (share: number) => raise(table, you, h.currentBet + Math.round((pot + legal.toCall) * share))
  const size = 0.45 + rnd(40) / 100

  if (legal.canCheck) {
    if (legal.canRaise && ((edge > 1.45 && luck < 0.75) || (edge > 1.15 && luck < 0.25) || luck < 0.05)) return raiseTo(size)
    return { kind: 'check' }
  }

  const price = legal.toCall / (pot + legal.toCall)
  const big = Math.min(1, legal.toCall / Math.max(1, pot - legal.toCall))
  // Bets mean something: the bigger the bet, the better the hand needed to go on.
  const need = price + 0.02 + 0.1 * big
  if (legal.canRaise && ((edge > 1.8 && luck < 0.6) || (edge > 1.5 && luck < 0.2) || (h.street !== 'river' && luck < 0.03)))
    return raiseTo(size)
  if (h.street === 'preflop') {
    const cheap = legal.toCall <= table.cfg.bb
    if (edge > (cheap ? 0.95 : 1.15 + 0.35 * big) || (cheap && luck < 0.15)) return { kind: 'call' }
    return { kind: 'fold' }
  }
  return eq > need ? { kind: 'call' } : { kind: 'fold' }
}
