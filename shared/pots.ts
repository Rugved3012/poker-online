export interface PotPlayer {
  seat: number
  /** Chips put in that others must match: blinds, calls, bets and raises. */
  total: number
  /** Chips put in that nobody has to match, such as a late small blind. */
  dead: number
  folded: boolean
}

export interface Pot {
  amount: number
  /** Seats that can win this pot. */
  eligible: number[]
}

/**
 * Splits everything put in during a hand into a main pot and side pots.
 * Folded players' chips stay in, but only players still in the hand set pot levels.
 */
export function buildPots(players: readonly PotPlayer[]): Pot[] {
  const live = players.filter((p) => !p.folded)
  if (!live.length) return []
  const levels = [...new Set(live.map((p) => p.total))].sort((a, b) => a - b)
  const pots: Pot[] = []
  let from = 0
  for (const to of levels) {
    let amount = 0
    for (const p of players) amount += Math.min(p.total, to) - Math.min(p.total, from)
    pots.push({ amount, eligible: live.filter((p) => p.total >= to).map((p) => p.seat) })
    from = to
  }
  // A player who bet the most and then left leaves the extra behind.
  for (const p of players) pots[pots.length - 1].amount += Math.max(0, p.total - from)
  for (const p of players) pots[0].amount += p.dead
  return pots.filter((p) => p.amount > 0)
}

/** Shares a pot evenly. Chips that cannot be split go one each in the order given. */
export function splitPot(amount: number, winnersInOrder: readonly number[]): Map<number, number> {
  const share = Math.floor(amount / winnersInOrder.length)
  let odd = amount - share * winnersInOrder.length
  const out = new Map<number, number>()
  for (const seat of winnersInOrder) {
    out.set(seat, share + (odd > 0 ? 1 : 0))
    if (odd > 0) odd--
  }
  return out
}
