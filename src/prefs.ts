import { useSyncExternalStore } from 'react'
import { AVATARS, LEVELS, MAX_SEATS, type Avatar, type Level } from '../shared/config'

export type Felt = 'spruce' | 'midnight' | 'plum'

export interface Prefs {
  name: string
  avatar: Avatar
  sound: boolean
  volume: number
  /** Blue diamonds and green clubs, so suits are easier to tell apart. */
  fourColour: boolean
  felt: Felt
  /** Who you like to play against, and how a game against the computer is set up. */
  mode: 'friends' | 'computer'
  bots: number
  level: Level
}

const KEY = 'poker.prefs'
const start: Prefs = {
  name: '',
  avatar: AVATARS[Math.floor(Math.random() * AVATARS.length)],
  sound: true,
  volume: 0.7,
  fourColour: false,
  felt: 'spruce',
  mode: 'friends',
  bots: 5,
  level: 'normal',
}

function load(): Prefs {
  try {
    const p = { ...start, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } as Prefs
    if (!AVATARS.includes(p.avatar)) p.avatar = start.avatar
    if (!['spruce', 'midnight', 'plum'].includes(p.felt)) p.felt = 'spruce'
    if (p.mode !== 'computer') p.mode = 'friends'
    if (!Number.isInteger(p.bots) || p.bots < 1 || p.bots >= MAX_SEATS) p.bots = start.bots
    if (!LEVELS.includes(p.level)) p.level = start.level
    return p
  } catch {
    return start
  }
}

let now = load()
const listeners = new Set<() => void>()

export const prefs = () => now
export function setPrefs(change: Partial<Prefs>) {
  now = { ...now, ...change }
  try {
    localStorage.setItem(KEY, JSON.stringify(now))
  } catch {
    // Private browsing may refuse storage. The choice still holds until the page closes.
  }
  listeners.forEach((f) => f())
}
export const usePrefs = () =>
  useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => listeners.delete(f)
    },
    () => now,
  )

/**
 * The secret that proves which seat is yours. This tab keeps its own copy, so a refresh returns to
 * the same seat, and a shared copy lets you come back after closing the browser.
 */
export const seatKey = {
  own(code: string): string | null {
    try {
      return sessionStorage.getItem(`poker.seat.${code}`)
    } catch {
      return null
    }
  },
  shared(code: string): string | null {
    try {
      return localStorage.getItem(`poker.seat.${code}`)
    } catch {
      return null
    }
  },
  save(code: string, token: string) {
    try {
      sessionStorage.setItem(`poker.seat.${code}`, token)
      localStorage.setItem(`poker.seat.${code}`, token)
      sessionStorage.setItem('poker.last', code)
      localStorage.setItem('poker.last', code)
    } catch {
      // Without storage a refresh cannot find the seat again, but play goes on.
    }
  },
  /** Forgets this window's seat. The shared copy goes too, unless someone else here is using it. */
  drop(code: string, token: string | null) {
    try {
      sessionStorage.removeItem(`poker.seat.${code}`)
      if (localStorage.getItem(`poker.seat.${code}`) === token) localStorage.removeItem(`poker.seat.${code}`)
    } catch {
      // Nothing was stored.
    }
  },
  last(): string | null {
    try {
      const c = sessionStorage.getItem('poker.last') ?? localStorage.getItem('poker.last')
      return c && (sessionStorage.getItem(`poker.seat.${c}`) ?? localStorage.getItem(`poker.seat.${c}`)) ? c : null
    } catch {
      return null
    }
  },
}
