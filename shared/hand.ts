import { freshDeck, secureRandomInt, shuffle, type Card, type RandomInt } from './cards'
import { buildPots, splitPot, type Pot } from './pots'
import { describe, describeWin, rankHand, type HandRank } from './rank'

/**
 * One hand of no-limit Texas Hold'em.
 *
 * `HandState` is plain data and holds every secret (deck and hole cards), so it must never leave
 * the server. `HandEvent`s are the public story of the hand: nothing in them is secret.
 */

export type Street = 'preflop' | 'flop' | 'turn' | 'river'
export const STREETS: Street[] = ['preflop', 'flop', 'turn', 'river']

export interface HandPlayer {
  seat: number
  stack: number
  /** Chips in front of the player on this street. */
  bet: number
  /** Matched chips over the whole hand, this street included. */
  total: number
  dead: number
  cards: [Card, Card]
  folded: boolean
  allIn: boolean
  /** Has chosen an action on this street. Posting a blind is not a choice. */
  acted: boolean
  /** Hole cards are face up for everyone. */
  shown: boolean
  /** Gave up the cards face down at showdown. */
  mucked: boolean
  /** Last thing done on this street, shown beside the seat. */
  said: Said | null
}

export type Said = 'sb' | 'bb' | 'post' | 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'allin'

export interface Award {
  /** 0 is the main pot. */
  pot: number
  pots: number
  amount: number
  winners: { seat: number; amount: number }[]
  /** Missing when everyone else folded. */
  hand?: string
  best?: Card[]
}

export interface HandState {
  no: number
  /** `runout`: betting is over with players all in, the remaining cards are still to come. */
  status: 'betting' | 'runout' | 'done'
  street: Street
  board: Card[]
  deck: Card[]
  bb: number
  button: number
  sbSeat: number | null
  bbSeat: number
  /** Clockwise, starting left of the button. */
  players: HandPlayer[]
  toAct: number | null
  /** Goes up on every decision, so an old or repeated click can be recognised. */
  turn: number
  currentBet: number
  /** Size of the last full bet or raise on this street. */
  minRaise: number
  lastAggressor: number | null
  awards: Award[]
  showdown: boolean
}

export type ActionKind = 'fold' | 'check' | 'call' | 'raise'
export interface Action {
  kind: ActionKind
  /** For a bet or raise: the total to have in front this street. */
  to?: number
}

export type PostKind = 'sb' | 'bb' | 'post' | 'dead'

export type HandEvent =
  | { e: 'start'; no: number; button: number; sbSeat: number | null; bbSeat: number; seats: number[] }
  | { e: 'post'; seat: number; kind: PostKind; amount: number; bet: number; stack: number; allIn: boolean }
  | { e: 'deal'; seats: number[] }
  | {
      e: 'act'
      seat: number
      kind: ActionKind
      /** First bet of the street rather than a raise. */
      opening?: boolean
      add: number
      bet: number
      stack: number
      allIn: boolean
      why?: 'timeout' | 'left'
    }
  | { e: 'refund'; seat: number; amount: number; bet: number; stack: number }
  | { e: 'collect'; pots: Pot[] }
  | { e: 'street'; street: Street; cards: Card[] }
  | { e: 'reveal'; seat: number; cards: [Card, Card]; hand?: string; why: 'allin' | 'showdown' | 'choice' }
  | { e: 'muck'; seat: number }
  | { e: 'award'; award: Award; stacks: { seat: number; stack: number }[] }
  | { e: 'end' }

export interface Legal {
  toCall: number
  canCheck: boolean
  canRaise: boolean
  /** Smallest and largest total for a bet or raise. Equal when only all-in is possible. */
  minTo: number
  maxTo: number
}

export class IllegalAction extends Error {}

export interface StartHand {
  no: number
  bb: number
  sb: number
  button: number
  sbSeat: number | null
  bbSeat: number
  /** Everyone dealt in. `post` is a live blind and `dead` a dead one, for players coming back. */
  players: { seat: number; stack: number; post?: number; dead?: number }[]
  rnd?: RandomInt
  /** Only for tests: the exact deck to deal from, first card on top. */
  deck?: Card[]
}

/** Seats sorted clockwise, starting with the first one after `from`. */
export function clockwise<T extends { seat: number }>(list: readonly T[], from: number): T[] {
  const s = [...list].sort((a, b) => a.seat - b.seat)
  const i = s.findIndex((p) => p.seat > from)
  return i < 0 ? s : [...s.slice(i), ...s.slice(0, i)]
}

const live = (h: HandState) => h.players.filter((p) => !p.folded)
const canBet = (p: HandPlayer) => !p.folded && !p.allIn
export const playerAt = (h: HandState, seat: number) => h.players.find((p) => p.seat === seat)

function putIn(p: HandPlayer, want: number): number {
  const add = Math.min(want, p.stack)
  p.stack -= add
  p.bet += add
  p.total += add
  if (p.stack === 0) p.allIn = true
  return add
}

export function startHand(o: StartHand): { hand: HandState; events: HandEvent[] } {
  if (o.players.length < 2) throw new Error('a hand needs two players')
  if (o.players.some((p) => !Number.isInteger(p.stack) || p.stack < 1)) throw new Error('bad stack')
  const deck = o.deck ? [...o.deck] : shuffle(freshDeck(), o.rnd ?? secureRandomInt)
  const order = clockwise(o.players, o.button)
  const events: HandEvent[] = []

  const h: HandState = {
    no: o.no,
    status: 'betting',
    street: 'preflop',
    board: [],
    deck,
    bb: o.bb,
    button: o.button,
    sbSeat: o.sbSeat,
    bbSeat: o.bbSeat,
    players: order.map((p) => ({
      seat: p.seat,
      stack: p.stack,
      bet: 0,
      total: 0,
      dead: 0,
      cards: ['', ''],
      folded: false,
      allIn: false,
      acted: false,
      shown: false,
      mucked: false,
      said: null,
    })),
    toAct: null,
    turn: 0,
    currentBet: o.bb,
    minRaise: o.bb,
    lastAggressor: null,
    awards: [],
    showdown: false,
  }
  events.push({
    e: 'start',
    no: h.no,
    button: h.button,
    sbSeat: h.sbSeat,
    bbSeat: h.bbSeat,
    seats: h.players.map((p) => p.seat),
  })

  const post = (seat: number, kind: PostKind, want: number) => {
    const p = playerAt(h, seat)!
    let amount: number
    if (kind === 'dead') {
      amount = Math.min(want, p.stack)
      p.stack -= amount
      p.dead += amount
      if (p.stack === 0) p.allIn = true
    } else {
      amount = putIn(p, want)
      p.said = p.allIn ? 'allin' : kind
    }
    if (amount > 0) events.push({ e: 'post', seat, kind, amount, bet: p.bet, stack: p.stack, allIn: p.allIn })
  }
  if (h.sbSeat !== null) post(h.sbSeat, 'sb', o.sb)
  post(h.bbSeat, 'bb', o.bb)
  for (const p of order) {
    // The live blind goes in first, so a short stack is never all in with dead money alone.
    if (p.post && p.seat !== h.bbSeat && p.seat !== h.sbSeat) post(p.seat, 'post', p.post)
    if (p.dead && p.seat !== h.bbSeat && p.seat !== h.sbSeat) post(p.seat, 'dead', p.dead)
  }

  // One card each, twice around, starting left of the button.
  for (let round = 0; round < 2; round++) for (const p of h.players) p.cards[round] = h.deck.shift()!
  events.push({ e: 'deal', seats: h.players.map((p) => p.seat) })

  moveOn(h, h.bbSeat, events)
  return { hand: h, events }
}

/** The bet this player must match. Chips nobody else can match do not have to be called. */
function target(h: HandState, p: HandPlayer): number {
  const others = live(h).filter((o) => o !== p)
  if (others.some(canBet)) return h.currentBet
  return Math.min(h.currentBet, Math.max(0, ...others.map((o) => o.bet)))
}

function mustAct(h: HandState, p: HandPlayer): boolean {
  if (!canBet(p)) return false
  const goal = target(h, p)
  if (p.bet < goal) return true
  return !p.acted && live(h).some((o) => o !== p && canBet(o))
}

export function legalFor(h: HandState, seat: number): Legal | null {
  const p = playerAt(h, seat)
  if (h.status !== 'betting' || h.toAct !== seat || !p) return null
  const goal = target(h, p)
  const toCall = Math.min(p.stack, Math.max(0, goal - p.bet))
  const maxTo = p.bet + p.stack
  // Someone who has already acted may raise again only when facing at least a full raise,
  // which several short all-ins can add up to.
  const reopened = !p.acted || h.currentBet - p.bet >= h.minRaise
  const canRaise = reopened && maxTo > h.currentBet && live(h).some((o) => o !== p && canBet(o))
  return {
    toCall,
    canCheck: toCall === 0,
    canRaise,
    minTo: canRaise ? Math.min(maxTo, h.currentBet + h.minRaise) : 0,
    maxTo: canRaise ? maxTo : 0,
  }
}

export function applyAction(h: HandState, seat: number, action: Action, why?: 'timeout'): HandEvent[] {
  const legal = legalFor(h, seat)
  if (!legal) throw new IllegalAction('It is not your turn.')
  const p = playerAt(h, seat)!
  const events: HandEvent[] = []
  const done = (kind: ActionKind, add: number, opening?: boolean) =>
    events.push({
      e: 'act',
      seat,
      kind,
      add,
      bet: p.bet,
      stack: p.stack,
      allIn: p.allIn,
      ...(opening ? { opening } : {}),
      ...(why ? { why } : {}),
    })

  switch (action.kind) {
    case 'fold':
      p.folded = true
      done('fold', 0)
      break
    case 'check':
      if (!legal.canCheck) throw new IllegalAction('You cannot check: there is a bet to call.')
      done('check', 0)
      break
    case 'call':
      if (legal.canCheck) throw new IllegalAction('There is nothing to call.')
      done('call', putIn(p, legal.toCall))
      break
    case 'raise': {
      const to = action.to
      if (!legal.canRaise) throw new IllegalAction('You can only call or fold here.')
      if (typeof to !== 'number' || !Number.isSafeInteger(to)) throw new IllegalAction('That is not a whole number of chips.')
      if (to > legal.maxTo) throw new IllegalAction('That is more than you have.')
      if (to < legal.minTo) throw new IllegalAction(`The smallest amount is ${legal.minTo}.`)
      const opening = h.currentBet === 0
      const by = to - h.currentBet
      const add = putIn(p, to - p.bet)
      if (by >= h.minRaise) h.minRaise = by
      h.currentBet = to
      h.lastAggressor = seat
      done('raise', add, opening)
      break
    }
    default:
      throw new IllegalAction('Unknown action.')
  }
  p.acted = true
  const last = events[0] as Extract<HandEvent, { e: 'act' }>
  p.said = p.allIn ? 'allin' : last.opening ? 'bet' : last.kind
  moveOn(h, seat, events)
  return events
}

/** Folds a player who leaves the table, even out of turn. All-in players stay in the hand. */
export function leaveHand(h: HandState, seat: number): HandEvent[] {
  const p = playerAt(h, seat)
  if (h.status !== 'betting' || !p || p.folded || p.allIn) return []
  const events: HandEvent[] = []
  p.folded = true
  p.said = 'fold'
  events.push({ e: 'act', seat, kind: 'fold', add: 0, bet: p.bet, stack: p.stack, allIn: false, why: 'left' })
  // Out of turn: the player whose turn it is keeps it, unless nothing is left to decide.
  const current = h.toAct
  if (current !== null && current !== seat && live(h).length > 1 && mustAct(h, playerAt(h, current)!)) return events
  moveOn(h, current ?? seat, events)
  return events
}

/** Finds the next player to act, or closes the street. */
function moveOn(h: HandState, from: number, events: HandEvent[]): void {
  h.toAct = null
  if (live(h).length > 1) {
    const next = clockwise(h.players, from).find((p) => mustAct(h, p))
    if (next) {
      h.toAct = next.seat
      h.turn++
      return
    }
  }
  closeStreet(h, events)
}

function closeStreet(h: HandState, events: HandEvent[]): void {
  // Give back the part of a bet that nobody matched.
  const byBet = [...h.players].sort((a, b) => b.bet - a.bet)
  const top = byBet[0]
  const extra = top.bet - byBet[1].bet
  if (extra > 0 && !top.folded) {
    top.bet -= extra
    top.total -= extra
    top.stack += extra
    if (top.allIn) top.said = null
    top.allIn = false
    events.push({ e: 'refund', seat: top.seat, amount: extra, bet: top.bet, stack: top.stack })
  }
  const moved = h.players.some((p) => p.bet > 0 || (h.street === 'preflop' && p.dead > 0))
  for (const p of h.players) {
    p.bet = 0
    p.acted = false
  }
  h.currentBet = 0
  h.minRaise = h.bb
  if (moved) events.push({ e: 'collect', pots: buildPots(h.players) })

  const left = live(h)
  if (left.length === 1) return finishByFold(h, left[0], events)
  if (h.street === 'river') return showdown(h, events)
  if (left.filter(canBet).length <= 1) {
    h.status = 'runout'
    for (const p of clockwise(left, h.button)) reveal(h, p, 'allin', events)
    return
  }
  dealStreet(h, events)
  moveOn(h, h.button, events)
}

function dealStreet(h: HandState, events: HandEvent[]): void {
  h.street = STREETS[STREETS.indexOf(h.street) + 1]
  h.lastAggressor = null
  for (const p of h.players) if (p.said !== 'fold' && p.said !== 'allin') p.said = null
  h.deck.shift() // burn card
  const cards = h.deck.splice(0, h.street === 'flop' ? 3 : 1)
  h.board.push(...cards)
  events.push({ e: 'street', street: h.street, cards })
}

/** With players all in: deals the next street, or settles the hand after the river. */
export function stepRunout(h: HandState): HandEvent[] {
  if (h.status !== 'runout') return []
  const events: HandEvent[] = []
  if (h.street === 'river') showdown(h, events)
  else dealStreet(h, events)
  return events
}

function reveal(h: HandState, p: HandPlayer, why: 'allin' | 'showdown' | 'choice', events: HandEvent[]): void {
  if (p.shown) return
  p.shown = true
  p.mucked = false
  events.push({
    e: 'reveal',
    seat: p.seat,
    cards: [...p.cards],
    why,
    ...(h.board.length >= 3 ? { hand: describe(rankHand([...p.cards, ...h.board])) } : {}),
  })
}

/** After the hand, a player may turn over cards that were not shown. */
export function showCards(h: HandState, seat: number): HandEvent[] {
  const p = playerAt(h, seat)
  if (h.status !== 'done' || !p || p.shown) return []
  const events: HandEvent[] = []
  reveal(h, p, 'choice', events)
  return events
}

function pay(h: HandState, award: Award, events: HandEvent[]): void {
  h.awards.push(award)
  for (const w of award.winners) playerAt(h, w.seat)!.stack += w.amount
  events.push({
    e: 'award',
    award,
    stacks: award.winners.map((w) => ({ seat: w.seat, stack: playerAt(h, w.seat)!.stack })),
  })
}

function finish(h: HandState, events: HandEvent[]): void {
  h.status = 'done'
  h.toAct = null
  events.push({ e: 'end' })
}

function finishByFold(h: HandState, winner: HandPlayer, events: HandEvent[]): void {
  const amount = buildPots(h.players).reduce((n, p) => n + p.amount, 0)
  pay(h, { pot: 0, pots: 1, amount, winners: [{ seat: winner.seat, amount }] }, events)
  finish(h, events)
}

function showdown(h: HandState, events: HandEvent[]): void {
  h.showdown = true
  const pots = buildPots(h.players)
  const ranks = new Map<number, HandRank>()
  for (const p of live(h)) ranks.set(p.seat, rankHand([...p.cards, ...h.board]))
  const score = (seat: number) => ranks.get(seat)!.score

  // The last player to bet or raise on the river shows first, otherwise the first one left of the
  // button. After that a player shows only a hand that can still win some pot.
  const aggressor = h.lastAggressor !== null ? playerAt(h, h.lastAggressor) : undefined
  let order = clockwise(live(h), h.button)
  if (aggressor && !aggressor.folded) {
    const i = order.indexOf(aggressor)
    order = [...order.slice(i), ...order.slice(0, i)]
  }
  const seen: number[] = []
  for (const p of order) {
    const wins = pots.some(
      (pot) => pot.eligible.includes(p.seat) && seen.every((s) => !pot.eligible.includes(s) || score(s) <= score(p.seat)),
    )
    if (p.shown || wins) {
      reveal(h, p, 'showdown', events)
      seen.push(p.seat)
    } else {
      p.mucked = true
      events.push({ e: 'muck', seat: p.seat })
    }
  }

  // Side pots are settled first and the main pot last.
  for (let i = pots.length - 1; i >= 0; i--) {
    const pot = pots[i]
    const top = Math.max(...pot.eligible.map(score))
    const winners = clockwise(
      pot.eligible.filter((s) => score(s) === top).map((seat) => ({ seat })),
      h.button,
    ).map((w) => w.seat)
    const shares = splitPot(pot.amount, winners)
    const rank = ranks.get(winners[0])!
    pay(
      h,
      {
        pot: i,
        pots: pots.length,
        amount: pot.amount,
        winners: winners.map((seat) => ({ seat, amount: shares.get(seat)! })),
        hand: describeWin(
          rank,
          pot.eligible.map((s) => ranks.get(s)!),
        ),
        best: rank.best,
      },
      events,
    )
  }
  finish(h, events)
}

/** Every chip in play in this hand. Used to check that none appear or vanish. */
export const chipsInHand = (h: HandState): number =>
  h.players.reduce((n, p) => n + p.stack, 0) +
  (h.status === 'done' ? 0 : h.players.reduce((n, p) => n + p.total + p.dead, 0))
