/**
 * Who pays the blinds and who has the button.
 *
 * The big blind always moves to the next player, so nobody pays it twice in a row or skips it.
 * The small blind is whoever had the big blind last hand; if that player is gone the small blind is
 * not posted ("dead"), and the button may then rest on an empty seat for a hand. This is the
 * dead button rule used in card rooms.
 */
export interface SeatStatus {
  seat: number
  /** Has chips, is not sitting out. */
  ready: boolean
  /** Blinds passed over this player, or the player is new. */
  owesBB: boolean
  owesSB: boolean
  /** Would rather pay what is owed now than wait for the big blind. */
  payNow: boolean
}

export interface LastPositions {
  button: number
  /** The seat that had, or would have had, the small blind. */
  sb: number
  bb: number
  /** Whether that hand was between two players only. */
  headsUp: boolean
}

export interface Deal {
  button: number
  sbSeat: number | null
  bbSeat: number
  players: { seat: number; post: 'none' | 'bb' | 'sb' | 'both' }[]
  next: LastPositions
}

const after = (seats: number[], from: number) => {
  const s = [...seats].sort((a, b) => a - b)
  return s.find((x) => x > from) ?? s[0]
}
const before = (seats: number[], from: number) => {
  const s = [...seats].sort((a, b) => b - a)
  return s.find((x) => x < from) ?? s[0]
}
/** True when `x` comes strictly after `a` and strictly before `b`, going clockwise. */
export const between = (a: number, x: number, b: number) =>
  a < b ? a < x && x < b : a > b ? x > a || x < b : x !== a

export function planDeal(
  seats: readonly SeatStatus[],
  last: LastPositions | null,
  /** Same person still sits where the big blind was, so the small blind can be collected. */
  bbStillThere: boolean,
  pickFirst: (n: number) => number,
): Deal | null {
  const ready = seats.filter((s) => s.ready)
  if (ready.length < 2) return null
  const debt = (s: SeatStatus) => s.owesBB || s.owesSB
  const paidUp = ready.filter((s) => !debt(s))

  // First hand, or not enough regular players left to carry on from: everyone starts clean.
  const fresh = (): Deal => {
    const all = ready.map((s) => s.seat)
    let bb: number
    if (last) bb = after(all, last.bb)
    else {
      const sorted = [...all].sort((a, b) => a - b)
      const button = sorted[pickFirst(sorted.length)]
      bb = all.length === 2 ? after(all, button) : after(all, after(all, button))
    }
    const sb = before(all, bb)
    const button = all.length === 2 ? sb : before(all, sb)
    return {
      button,
      sbSeat: sb,
      bbSeat: bb,
      players: all.map((seat) => ({ seat, post: 'none' })),
      next: { button, sb, bb, headsUp: all.length === 2 },
    }
  }
  if (!last || paidUp.length < 2) {
    // One regular and the big blind just passed them: keep the order, clear the debts.
    return fresh()
  }

  const bb = after(ready.map((s) => s.seat), last.bb)
  const sbSpot = last.bb
  const button = last.headsUp ? null : last.sb
  const dealt = ready.filter((s) => {
    if (s.seat === bb || !debt(s)) return true
    if (!s.payNow) return false
    // Nobody may buy in between the button and the big blind.
    return button === null ? s.seat !== sbSpot : !between(button, s.seat, bb)
  })
  if (dealt.length < 2) return fresh()

  const ids = dealt.map((s) => s.seat)
  const players = dealt.map((s) => ({
    seat: s.seat,
    post: (s.seat === bb || !debt(s)
      ? 'none'
      : s.owesBB && s.owesSB
        ? 'both'
        : s.owesBB
          ? 'bb'
          : 'sb') as 'none' | 'bb' | 'sb' | 'both',
  }))

  if (ids.length === 2) {
    const sb = ids.find((x) => x !== bb)!
    return {
      button: sb,
      sbSeat: sb,
      bbSeat: bb,
      players: players.map((p) => ({ ...p, post: 'none' })),
      next: { button: sb, sb, bb, headsUp: true },
    }
  }
  const sbAlive = bbStillThere && ids.includes(sbSpot) && players.find((p) => p.seat === sbSpot)!.post === 'none'
  const btn = button ?? before(ids.filter((x) => x !== bb), sbSpot)
  return {
    button: btn,
    sbSeat: sbAlive ? sbSpot : null,
    bbSeat: bb,
    players,
    next: { button: btn, sb: sbSpot, bb, headsUp: false },
  }
}
