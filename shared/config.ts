/** Change the name here and it changes everywhere, including the page title and share text. */
export const APP_NAME = 'Poker Online'

/** Who made the game. Shown at the foot of the home page. */
export const MAKERS = [
  ['Nikita Kaner', 'https://github.com/nikitaa679'],
  ['Rugved Korhale', 'https://github.com/Rugved3012'],
] as const

/** Raised when old and new pages can no longer understand each other. */
export const PROTOCOL = 2

export const MAX_SEATS = 9
export const NAME_MAX = 14
export const CHAT_MAX = 140

export interface TableConfig {
  sb: number
  bb: number
  /** Chips each player starts with. */
  buyIn: number
  turnSecs: number
  seats: number
}

export const BLINDS: [number, number][] = [
  [5, 10],
  [10, 20],
  [25, 50],
  [50, 100],
  [100, 200],
  [500, 1000],
]
export const STACKS_IN_BB = [50, 100, 200]
export const TURN_SECS = [15, 25, 40, 60]

export const DEFAULT_CONFIG: TableConfig = { sb: 10, bb: 20, buyIn: 2000, turnSecs: 25, seats: 6 }

/** How well the computer players play. */
export const LEVELS = ['easy', 'normal', 'hard'] as const
export type Level = (typeof LEVELS)[number]

/** A table for one person: this many computer players sit down with you. */
export interface Solo {
  bots: number
  level: Level
}
export function checkSolo(v: unknown, seats: number): Solo | null {
  if (!v || typeof v !== 'object') return null
  const { bots, level } = v as Record<string, unknown>
  if (!Number.isInteger(bots) || (bots as number) < 1 || (bots as number) > seats - 1) return null
  if (!LEVELS.includes(level as Level)) return null
  return { bots, level } as Solo
}

/** Extra thinking time each player can draw on when the normal time runs out. */
export const BANK_START_MS = 30_000
export const BANK_MAX_MS = 60_000
export const BANK_PER_HAND_MS = 1_500

/** The people you can be at the table. Named after what they wear, since the names belong to the players. */
export const AVATARS = ['tweed', 'violet', 'denim', 'knit', 'hoodie', 'specs', 'orchid', 'pinstripe', 'greentie', 'blush', 'smoke', 'umber', 'noir'] as const
export type Avatar = (typeof AVATARS)[number]

export const QUICK_CHATS = ['Nice hand', 'Good fold', 'Unlucky', 'I had it', 'Thank you', 'Your turn'] as const

export function checkConfig(c: unknown): TableConfig | null {
  if (!c || typeof c !== 'object') return null
  const { sb, bb, buyIn, turnSecs, seats } = c as Record<string, unknown>
  if (!BLINDS.some(([s, b]) => s === sb && b === bb)) return null
  if (!STACKS_IN_BB.some((n) => n * (bb as number) === buyIn)) return null
  if (!TURN_SECS.includes(turnSecs as number)) return null
  if (!Number.isInteger(seats) || (seats as number) < 2 || (seats as number) > MAX_SEATS) return null
  return { sb, bb, buyIn, turnSecs, seats } as TableConfig
}

/** Letters and digits that are hard to mix up when read aloud or typed. */
export const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ'
export const CODE_LENGTH = 6
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH)
export const isCode = (s: string) =>
  s.length === CODE_LENGTH && [...s].every((ch) => CODE_ALPHABET.includes(ch))

/** Removes invisible and direction-changing characters, which can be used to fake another name. */
export function cleanText(s: unknown, max: number): string {
  if (typeof s !== 'string') return ''
  return [
    ...s
      .slice(0, max * 8)
      .normalize('NFC')
      .replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cs}\p{Zl}\p{Zp}]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  ]
    .slice(0, max)
    .join('')
    .trim()
}
