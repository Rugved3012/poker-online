import { secureRandomInt } from '../shared/cards'
import { AVATARS, checkConfig, checkSolo, cleanText, CODE_ALPHABET, CODE_LENGTH, NAME_MAX, type Avatar, type Solo, type TableConfig } from '../shared/config'

/** What somebody asks for when they open a table, already checked. */
export interface Order {
  cfg: TableConfig
  name: string
  avatar: Avatar
  solo: Solo | null
}

/** Longest request that can be a real one. */
export const ORDER_MAX = 1024

export const newCode = () => Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[secureRandomInt(CODE_ALPHABET.length)]).join('')

export function readOrder(text: string): Order | { error: string; status: number } {
  if (text.length > ORDER_MAX) return { error: 'Too long', status: 413 }
  let body: Record<string, unknown>
  try {
    body = JSON.parse(text)
  } catch {
    return { error: 'Not understood', status: 400 }
  }
  const cfg = checkConfig(body?.cfg)
  const name = cleanText(body?.name, NAME_MAX)
  const avatar = body?.avatar as Avatar
  if (!cfg || !name || !AVATARS.includes(avatar)) return { error: 'Please check the table settings and your name.', status: 400 }
  const solo = body.solo === undefined ? null : checkSolo(body.solo, cfg.seats)
  if (body.solo !== undefined && !solo) return { error: 'Please check the number of computer players.', status: 400 }
  return { cfg, name, avatar, solo }
}

/** Only pages served from this same address may talk to the tables. */
export function sameSite(origin: string | null | undefined, host: string | null | undefined): boolean {
  if (!origin || !host) return false
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}
