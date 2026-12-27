/** Change the name here and it changes everywhere, including the page title and share text. */
export const APP_NAME = 'Poker Online'

/** Raised when old and new pages can no longer understand each other. */
export const PROTOCOL = 1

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

/** Extra thinking time each player can draw on when the normal time runs out. */
export const BANK_START_MS = 30_000
export const BANK_MAX_MS = 60_000
export const BANK_PER_HAND_MS = 1_500

export const AVATARS = [
  'horse',
  'clover',
  'lotus',
  'moon',
  'anchor',
  'bolt',
  'pinwheel',
  'chai',
  'cricket',
  'pepper',
  'flame',
  'fish',
  'cat',
  'bird',
  'rocket',
  'crown',
] as const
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
