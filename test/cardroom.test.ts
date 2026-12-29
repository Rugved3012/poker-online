import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { AVATARS } from '../shared/config'
import { BODY, DEALER } from '../src/three/cast'
import { chipsFor, VALUES } from '../src/three/change'
import { edge, places, RAIL, viewFor, type TableSize } from '../src/three/places'

const SCREENS = [0.5, 0.6, 0.7, 0.9, 1.1, 1.33, 1.58, 1.78, 2.2]
const inside = (t: TableSize, x: number, z: number) => {
  const p = (Math.abs(x) / (t.a - RAIL)) ** 2.35 + (Math.abs(z) / (t.b - RAIL)) ** 2.35
  return p <= 1.02
}

describe('the 3D card room', () => {
  it('gives everybody a chair of their own on every screen shape', () => {
    for (const aspect of SCREENS)
      for (let seats = 2; seats <= 9; seats++)
        for (const seated of [true, false]) {
          const v = viewFor(aspect, seated ? seats - 1 : seats)
          const all = places(v, seats, seated)
          expect(all).toHaveLength(seats)
          const dealer = { x: 0, z: -v.b }
          for (const [i, p] of all.entries()) {
            const label = `screen ${aspect}, ${seats} seats, chair ${i}`
            expect(Math.hypot(p.x - dealer.x, p.z - dealer.z), `${label} and the dealer`).toBeGreaterThan(0.3)
            for (const q of all.slice(i + 1)) expect(Math.hypot(p.x - q.x, p.z - q.z), label).toBeGreaterThan(0.3)
          }
        }
  })

  it('keeps chips and cards on the cloth', () => {
    for (const aspect of SCREENS)
      for (let seats = 2; seats <= 9; seats++) {
        const v = viewFor(aspect, seats - 1)
        for (const p of places(v, seats, true)) for (const s of [p.stack, p.bet, p.cards, p.button]) expect(inside(v, s.x, s.z), `screen ${aspect}, ${seats} seats, angle ${p.deg}`).toBe(true)
      }
  })

  it('seats people clockwise, starting on your left', () => {
    const [me, ...others] = places(viewFor(1.6, 5), 6, true)
    expect(me.deg).toBe(180)
    expect(others.map((p) => p.deg)).toEqual([...others.map((p) => p.deg)].sort((a, b) => a - b))
    expect(others[0].x).toBeLessThan(0)
  })

  it('points every chair at the table', () => {
    for (let d = 0; d < 360; d += 7) {
      const e = edge({ a: 1.24, b: 0.78 }, d)
      expect(Math.hypot(e.nx, e.nz)).toBeCloseTo(1, 5)
      expect(e.x * e.nx + e.z * e.nz).toBeLessThan(0)
    }
  })

  it('shows exactly the right amount in chips', () => {
    for (const n of [0, 1, 7, 10, 20, 35, 95, 480, 1000, 1980, 2000, 9999, 25_000, 123_456, 1_000_000])
      for (const want of [4, 14, 26]) {
        const list = chipsFor(n, want)
        expect(list.reduce((a, b) => a + b, 0), `${n} in ${want}`).toBe(n)
        expect(list.every((v) => VALUES.includes(v))).toBe(true)
        expect(list.length).toBeLessThanOrEqual(60)
      }
  })

  it('has a body and a portrait for every character', () => {
    const files = Object.values(BODY).map((b) => b.file)
    expect(new Set(files).size).toBe(AVATARS.length)
    expect(files).not.toContain(DEALER)
    for (const a of AVATARS) {
      expect(existsSync(`public/3d/people/${BODY[a].file}.glb`), a).toBe(true)
      expect(existsSync(`public/3d/people-hq/${BODY[a].file}.glb`), a).toBe(true)
      expect(existsSync(`public/3d/faces/${a}.webp`), a).toBe(true)
    }
    expect(existsSync(`public/3d/people/${DEALER}.glb`)).toBe(true)
  })
})
