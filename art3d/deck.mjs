// Prints the whole deck onto one picture: 13 columns, one row per suit, then the back.
// node art3d/deck.mjs   (uses the painted court cards in art3d/cards)
import { existsSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import sharp from 'sharp'

const W = 300
const H = 420
const DIR = 'art3d/cards'
const RANKS = '23456789TJQKA'
const SUITS = 'cdhs'
const PATH = {
  s: 'M0-36C9-20 31-9 31 9c0 16-19 21-27 8 1 10 5 15 10 19h-28c5-4 9-9 10-19-8 13-27 8-27-8 0-18 22-29 31-45Z',
  h: 'M0 34C-37 8-37-14-29-24-20-34-5-30 0-15 5-30 20-34 29-24 37-14 37 8 0 34Z',
  c: 'M0-35a15 15 0 0 1 12 24A15 15 0 1 1 5 12c1 11 4 17 10 21h-30c6-4 9-10 10-21A15 15 0 1 1-12-11 15 15 0 0 1 0-35Z',
  d: 'M0-37C6-22 17-9 27 0 17 9 6 22 0 37-6 22-17 9-27 0-17-9-6-22 0-37Z',
}
const L = 106, R = 194, M = 150, T = 78, B = 342, C = 210
const PIPS = {
  2: [[M, T], [M, B]], 3: [[M, T], [M, C], [M, B]], 4: [[L, T], [R, T], [L, B], [R, B]], 5: [[L, T], [R, T], [M, C], [L, B], [R, B]],
  6: [[L, T], [R, T], [L, C], [R, C], [L, B], [R, B]], 7: [[L, T], [R, T], [M, 144], [L, C], [R, C], [L, B], [R, B]],
  8: [[L, T], [R, T], [M, 144], [L, C], [R, C], [M, 276], [L, B], [R, B]],
  9: [[L, T], [R, T], [L, 166], [R, 166], [M, C], [L, 254], [R, 254], [L, B], [R, B]],
  10: [[L, T], [R, T], [M, 122], [L, 166], [R, 166], [L, 254], [R, 254], [M, 298], [L, B], [R, B]],
}
const font = readFileSync('node_modules/@fontsource-variable/besley/files/besley-latin-wght-normal.woff2').toString('base64')
const pic = (f) => `data:image/png;base64,${readFileSync(`${DIR}/${f}.png`).toString('base64')}`

function face(r, s, four) {
  const n = RANKS.indexOf(r) + 2
  // Deeper than printed red, because the warm lamp lightens it.
  const RED = '#930012'
  const ink = s === 'h' ? RED : s === 'd' ? (four ? '#0b3f92' : RED) : s === 'c' ? (four ? '#07562b' : '#121014') : '#121014'
  const suit = (x, y, k, flip) => `<path d="${PATH[s]}" transform="translate(${x} ${y}) scale(${k} ${flip ? -k : k})"/>`
  const corner = `<g><text x="36" y="66" font-size="${r === 'T' ? 60 : 68}" text-anchor="middle" ${r === 'T' ? 'textLength="56" lengthAdjust="spacingAndGlyphs"' : ''}>${r === 'T' ? '10' : r}</text>${suit(36, 100, 0.74)}</g>`
  let body = ''
  if (n > 10 && n < 14) {
    const f = `${r}-${s}`
    body = existsSync(`${DIR}/${f}.png`) ? `<image href="${pic(f)}" x="66" y="42" width="168" height="336" preserveAspectRatio="none"/>` : `<rect x="66" y="42" width="168" height="336" fill="#eee"/>`
    body += `<rect x="66" y="42" width="168" height="336" fill="none" stroke="#1b2350" stroke-width="2"/>`
    body += suit(90, 74, 0.62) + `<g transform="rotate(180 150 210)">${suit(90, 74, 0.62)}</g>`
  } else if (n === 14) body = suit(M, C, s === 's' ? 2.9 : 2.1) + (s === 's' ? '<path d="M150 158 168 212 150 264 132 212Z" fill="none" stroke="#fbf8f1" stroke-width="3"/><circle cx="150" cy="211" r="9" fill="none" stroke="#fbf8f1" stroke-width="3"/>' : '')
  else body = PIPS[n].map(([x, y]) => suit(x, y, 0.92, y > C)).join('')
  return `<g fill="${ink}">${body}${corner}<g transform="rotate(180 150 210)">${corner}</g></g>`
}

const page = (four) => {
  let g = ''
  SUITS.split('').forEach((s, y) => RANKS.split('').forEach((r, x) => (g += `<svg x="${x * W}" y="${y * H}" width="${W}" height="${H}" viewBox="0 0 300 420"><rect width="300" height="420" fill="#fbf8f1"/>${face(r, s, four)}</svg>`)))
  g += `<rect y="${4 * H}" width="${W}" height="${H}" fill="#fbf8f1"/>` + (existsSync(`${DIR}/back.png`) ? `<image href="${pic('back')}" x="0" y="${4 * H}" width="${W}" height="${H}" preserveAspectRatio="none"/>` : `<rect x="14" y="${4 * H + 14}" width="272" height="392" rx="10" fill="#7a1f2b"/>`)
  return `<style>@font-face{font-family:Deck;src:url(data:font/woff2;base64,${font});font-weight:400 900}body{margin:0}text{font-family:Deck;font-weight:640}</style><svg xmlns="http://www.w3.org/2000/svg" width="${13 * W}" height="${5 * H}">${g}</svg>`
}

const b = await chromium.launch({ channel: 'chrome' })
const p = await b.newPage({ viewport: { width: 13 * W, height: 5 * H } })
for (const four of [false, true]) {
  await p.setContent(page(four))
  await p.evaluate(() => document.fonts.ready)
  await p.waitForTimeout(500)
  const png = await p.screenshot({ type: 'png' })
  await sharp(png).webp({ quality: 88 }).toFile(`public/3d/${four ? 'deck4' : 'deck'}.webp`)
}
await b.close()
console.log('deck printed')
