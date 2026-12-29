import { AVATARS, checkConfig, CHAT_MAX, LEVELS, type Avatar, type Level, type TableConfig } from './config'
import type { Card } from './cards'
import type { ActionKind, Award, HandEvent, Legal, Said, Street } from './hand'
import type { Pot } from './pots'

/* ---------- What a browser may send ---------- */

export type ClientMsg =
  | { t: 'hello'; v: number; token?: string; take?: boolean }
  | { t: 'sit'; name: string; avatar: Avatar; seat?: number }
  | { t: 'act'; hand: number; turn: number; kind: ActionKind; to?: number }
  | { t: 'start' }
  | { t: 'pause'; on: boolean }
  | { t: 'lock'; on: boolean }
  | { t: 'out'; on: boolean }
  | { t: 'paynow'; on: boolean }
  | { t: 'chips' }
  | { t: 'leave' }
  | { t: 'show' }
  | { t: 'say'; text: string }
  | { t: 'kick'; pid: string }
  | { t: 'bot'; seat?: number }
  | { t: 'level'; level: Level }
  | { t: 'skip' }
  | { t: 'config'; cfg: TableConfig }

const KINDS: ActionKind[] = ['fold', 'check', 'call', 'raise']
const count = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0
const seatNo = (n: unknown): n is number => count(n) && n < 9

/** Turns raw text from the network into a message, or null when anything about it is wrong. */
export function parseClient(raw: unknown): ClientMsg | null {
  if (typeof raw !== 'string' || raw.length > 2048) return null
  let m: Record<string, unknown>
  try {
    m = JSON.parse(raw)
  } catch {
    return null
  }
  if (!m || typeof m !== 'object' || Array.isArray(m)) return null
  switch (m.t) {
    case 'hello':
      if (!count(m.v)) return null
      if (m.token !== undefined && !(typeof m.token === 'string' && /^[0-9a-f]{32}$/.test(m.token))) return null
      return { t: 'hello', v: m.v, ...(m.token ? { token: m.token as string } : {}), take: m.take === true }
    case 'sit':
      if (typeof m.name !== 'string' || m.name.length > 200) return null
      if (!AVATARS.includes(m.avatar as Avatar)) return null
      if (m.seat !== undefined && !seatNo(m.seat)) return null
      return { t: 'sit', name: m.name, avatar: m.avatar as Avatar, ...(m.seat !== undefined ? { seat: m.seat as number } : {}) }
    case 'act':
      if (!count(m.hand) || !count(m.turn) || !KINDS.includes(m.kind as ActionKind)) return null
      if (m.kind === 'raise' && !count(m.to)) return null
      return { t: 'act', hand: m.hand, turn: m.turn, kind: m.kind as ActionKind, ...(m.kind === 'raise' ? { to: m.to as number } : {}) }
    case 'pause':
    case 'lock':
    case 'out':
    case 'paynow':
      return typeof m.on === 'boolean' ? { t: m.t, on: m.on } : null
    case 'start':
    case 'chips':
    case 'leave':
    case 'show':
    case 'skip':
      return { t: m.t }
    case 'say':
      return typeof m.text === 'string' && m.text.length <= CHAT_MAX * 4 ? { t: 'say', text: m.text } : null
    case 'kick':
      return typeof m.pid === 'string' && m.pid.length <= 8 ? { t: 'kick', pid: m.pid } : null
    case 'bot':
      if (m.seat !== undefined && !seatNo(m.seat)) return null
      return { t: 'bot', ...(m.seat !== undefined ? { seat: m.seat as number } : {}) }
    case 'level':
      return LEVELS.includes(m.level as Level) ? { t: 'level', level: m.level as Level } : null
    case 'config': {
      const cfg = checkConfig(m.cfg)
      return cfg ? { t: 'config', cfg } : null
    }
    default:
      return null
  }
}

/* ---------- What a browser may see ---------- */

export interface SeatView {
  seat: number
  pid: string
  name: string
  avatar: Avatar
  bot: boolean
  host: boolean
  online: boolean
  stack: number
  /** Sitting out by choice or after not answering. */
  out: boolean
  /** Will be dealt in when the big blind arrives. */
  waiting: boolean
  inHand: boolean
  folded: boolean
  allIn: boolean
  bet: number
  said: Said | null
  /** Only ever filled in for cards that are face up on the table. */
  cards: [Card, Card] | null
  mucked: boolean
}

export interface HandView {
  no: number
  status: 'betting' | 'runout' | 'done'
  street: Street
  board: Card[]
  button: number
  sbSeat: number | null
  bbSeat: number
  /** Chips already gathered in the middle. */
  pots: Pot[]
  /** Everything in the middle and in front of players. */
  total: number
  toAct: number | null
  turn: number
  currentBet: number
  /** Server time when the normal time and then the extra time run out. 0 when nobody is waiting for you. */
  turnFrom: number
  turnEnds: number
  bankEnds: number
  awards: Award[]
  showdown: boolean
}

export interface You {
  pid: string
  name: string
  avatar: Avatar
  seat: number | null
  host: boolean
  cards: [Card, Card] | null
  legal: Legal | null
  stack: number
  /** What must be paid to come in now instead of waiting for the big blind. */
  owes: number
  payNow: boolean
  canShow: boolean
  /** Chips that "add chips" would give, or 0 when not possible. */
  canAdd: number
  /** Nobody else is waiting, so the rest of this hand can be left out. */
  canSkip: boolean
  /** Chips were asked for and arrive after this hand. */
  adding: boolean
  leaving: boolean
}

export interface ScoreLine {
  pid: string
  name: string
  avatar: Avatar
  bot: boolean
  seated: boolean
  bought: number
  chips: number
  hands: number
  won: number
  biggest: number
}

export interface LogLine {
  id: number
  k: 'hand' | 'act' | 'street' | 'win' | 'info' | 'chat'
  text: string
  /** Who said it, for chat. */
  who?: string
  pid?: string
}

export interface TableView {
  code: string
  cfg: TableConfig
  /** Settings that start with the next hand. */
  nextCfg: TableConfig | null
  started: boolean
  paused: boolean
  locked: boolean
  /** Opened to play against the computer. */
  solo: boolean
  /** How well the computer players play. */
  level: Level
  /** Server time when the next hand is dealt, if one is planned. */
  nextAt: number | null
  watching: number
  seats: (SeatView | null)[]
  hand: HandView | null
  scores: ScoreLine[]
}

export type ServerMsg =
  /** Who the server thinks you are. The token is sent only to its owner, once. */
  | { t: 'welcome'; pid: string | null; token?: string }
  /** The full picture, plus what just happened so it can be animated. */
  | { t: 'up'; now: number; table: TableView; you: You | null; ev: HandEvent[]; log: LogLine[]; all?: boolean }
  /** This player is already playing in another window. */
  | { t: 'busy'; name: string }
  | { t: 'oops'; text: string }
  | { t: 'gone'; why: 'notfound' | 'replaced' | 'closed' | 'reload' | 'kicked' | 'full' }
