import { freshDeck, type Card, type RandomInt } from '../shared/cards'
import type { Action } from '../shared/hand'
import type { TableView, You } from '../shared/protocol'
import { rankHand } from '../shared/rank'

/**
 * Computer players. A computer player is handed exactly what a person in that seat would see: the
 * public table and its own two cards. It has no way to look at the deck or at other hands.
 */

export const thinkingMs = (rnd: RandomInt) => 650 + rnd(1150)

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

export function chooseAction(table: TableView, you: You, rnd: RandomInt): Action {
  const h = table.hand!
  const legal = you.legal!
  const rivals = table.seats.filter((s) => s && s.inHand && !s.folded && s.pid !== you.pid).length
  const eq = equity(you.cards!, h.board, Math.max(1, rivals), rnd)
  /** 1 means exactly an average hand for this many players. */
  const edge = eq * (rivals + 1)
  const luck = rnd(100) / 100
  const pot = h.total

  const raiseTo = (share: number): Action => {
    const want = h.currentBet + Math.round((pot + legal.toCall) * share)
    const unit = Math.max(1, table.cfg.sb)
    let to = Math.max(legal.minTo, Math.round(want / unit) * unit)
    if (to >= legal.maxTo * 0.75) to = legal.maxTo
    return { kind: 'raise', to: Math.min(to, legal.maxTo) }
  }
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
