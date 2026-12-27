import { describe, expect, it } from 'vitest'
import { planDeal, type LastPositions, type SeatStatus } from '../shared/position'
import { seeded } from './helpers'

const at = (...seats: number[]): SeatStatus[] =>
  seats.map((seat) => ({ seat, ready: true, owesBB: false, owesSB: false, payNow: false }))
const last = (button: number, sb: number, bb: number, headsUp = false): LastPositions => ({ button, sb, bb, headsUp })
const zero = () => 0

describe('button and blinds', () => {
  it('moves one place each hand', () => {
    const d = planDeal(at(0, 1, 2, 3), last(0, 1, 2), true, zero)!
    expect(d).toMatchObject({ button: 1, sbSeat: 2, bbSeat: 3 })
  })

  it('needs two players', () => {
    expect(planDeal(at(3), null, false, zero)).toBeNull()
  })

  it('the first hand gives the button to a random player', () => {
    expect(planDeal(at(1, 4, 6), null, false, () => 2)).toMatchObject({ button: 6, sbSeat: 1, bbSeat: 4 })
    expect(planDeal(at(1, 4), null, false, zero)).toMatchObject({ button: 1, sbSeat: 1, bbSeat: 4 })
  })

  it('leaves the small blind unpaid when that player is gone, then rests the button on the empty seat', () => {
    // Seat 2 had the big blind and left.
    const a = planDeal(at(0, 1, 3), last(0, 1, 2), false, zero)!
    expect(a).toMatchObject({ button: 1, sbSeat: null, bbSeat: 3 })
    const b = planDeal(at(0, 1, 3), a.next, true, zero)!
    expect(b).toMatchObject({ button: 2, sbSeat: 3, bbSeat: 0 })
  })

  it('going from three players to two, nobody pays the big blind twice in a row', () => {
    // Seat 1 had the big blind. Seat 2 leaves. The big blind passes to seat 0.
    const d = planDeal(at(0, 1), last(2, 0, 1), true, zero)!
    expect(d).toMatchObject({ button: 1, sbSeat: 1, bbSeat: 0 })
  })

  it('going from two players to three, the newcomer pays the big blind when it arrives', () => {
    const seats = at(0, 1, 2)
    seats[2].owesBB = true
    const d = planDeal(seats, last(0, 0, 1, true), true, zero)!
    expect(d).toMatchObject({ button: 0, sbSeat: 1, bbSeat: 2 })
    expect(d.players.find((p) => p.seat === 2)!.post).toBe('none')
  })

  it('a newcomer waits for the big blind unless they pay now', () => {
    const seats = at(0, 1, 2, 3, 4)
    seats[4].owesBB = true
    const wait = planDeal(seats, last(0, 1, 2), true, zero)!
    expect(wait.players.map((p) => p.seat)).toEqual([0, 1, 2, 3])
    seats[4].payNow = true
    const pay = planDeal(seats, last(0, 1, 2), true, zero)!
    expect(pay.players.find((p) => p.seat === 4)!.post).toBe('bb')
  })

  it('nobody can buy in between the button and the big blind', () => {
    const seats = at(0, 2, 4, 6)
    seats.push({ seat: 3, ready: true, owesBB: true, owesSB: false, payNow: true })
    // Next hand: button 2, small blind 4, big blind 6.
    const d = planDeal(seats, last(0, 2, 4), true, zero)!
    expect(d).toMatchObject({ button: 2, sbSeat: 4, bbSeat: 6 })
    expect(d.players.map((p) => p.seat).sort()).toEqual([0, 2, 4, 6])
  })

  it('a player who missed both blinds pays both to come straight back', () => {
    const seats = at(0, 1, 2, 3, 4)
    Object.assign(seats[4], { owesBB: true, owesSB: true, payNow: true })
    expect(planDeal(seats, last(0, 1, 2), true, zero)!.players.find((p) => p.seat === 4)!.post).toBe('both')
  })

  it('over 20,000 random comings and goings the big blind goes round fairly', () => {
    const rnd = seeded(99)
    const size = 9
    let prev: LastPositions | null = null
    let bbWho = -1
    let who = 0
    const seats: (null | (SeatStatus & { id: number }))[] = Array(size).fill(null)
    for (let i = 0; i < 20_000; i++) {
      for (let k = 0; k < 2; k++) {
        const s = rnd(size)
        if (!seats[s]) seats[s] = { seat: s, ready: true, owesBB: prev !== null, owesSB: false, payNow: rnd(2) === 0, id: who++ }
        else if (rnd(4) === 0) seats[s] = null
        else seats[s]!.ready = rnd(4) > 0
      }
      const list = seats.filter((s) => s !== null)
      const still = prev !== null && seats[prev.bb]?.id === bbWho
      const d = planDeal(list, prev, still, rnd)
      if (!d) continue
      const ids = d.players.map((p) => p.seat)
      expect(ids.length).toBeGreaterThanOrEqual(2)
      expect(new Set(ids).size).toBe(ids.length)
      expect(ids).toContain(d.bbSeat)
      if (d.sbSeat !== null) expect(ids).toContain(d.sbSeat)
      expect(d.sbSeat).not.toBe(d.bbSeat)
      expect(ids.every((s) => seats[s]!.ready)).toBe(true)
      if (ids.length === 2) expect(d.button).toBe(d.sbSeat)
      else expect(d.button).not.toBe(d.bbSeat)
      // The same person never pays the big blind twice running.
      expect(seats[d.bbSeat]!.id).not.toBe(bbWho)
      for (const s of list) if (ids.includes(s.seat)) s.owesBB = s.owesSB = false
      bbWho = seats[d.bbSeat]!.id
      prev = d.next
    }
  })
})
