// Turns the raw renders into the small files the site loads.
import { mkdirSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'

mkdirSync('public/art', { recursive: true })

/** The shadow under the table is softened so the carpet shows through it. */
async function table(name) {
  const { data, info } = await sharp(`art/render/${name}.png`).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const { width: w, height: h } = info
  const fade = Math.min(w, h) * 0.1
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4 + 3
      if (data[i] >= 250) continue
      // The shadow dies away before the edge of the picture, or the edge would show on the carpet.
      const d = Math.min(1, Math.min(x, y, w - 1 - x, h - 1 - y) / fade)
      data[i] = Math.round(data[i] * 0.62 * d * d * (3 - 2 * d))
    }
  await sharp(data, { raw: info }).webp({ quality: 84, alphaQuality: 80, effort: 6 }).toFile(`public/art/${name}.webp`)
  await sharp(data, { raw: info }).resize({ width: Math.round(info.width / 2) }).webp({ quality: 82, alphaQuality: 80, effort: 6 }).toFile(`public/art/${name}-s.webp`)
}
for (const f of ['spruce', 'midnight', 'plum']) for (const s of ['wide', 'long', 'snug', 'mid', 'tall']) await table(`${s}-${f}`)

/** Chips: one column per value, one row per rotation. The dealer button is the last column. */
const W = 160
const H = 138
const parts = []
for (let i = 0; i < 10; i++)
  for (let t = 0; t < (i < 9 ? 3 : 1); t++) {
    const input = await sharp(`art/render/chip${i}-${t}.png`).toBuffer()
    const m = await sharp(input).metadata()
    parts.push({ input, left: i * W, top: t * H + (H - m.height) })
  }
await sharp({ create: { width: W * 10, height: H * 3, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite(parts)
  .webp({ quality: 88, alphaQuality: 90, effort: 6 })
  .toFile('public/art/chips.webp')

/** Card room carpet: a woven lattice with the four suits, drawn as a repeating tile. */
const T = 384
const suit = {
  spade: 'M0-34C10-20 30-8 30 8c0 16-19 21-26 8 1 9 4 14 9 18h-26c5-4 8-9 9-18-7 13-26 8-26-8 0-16 20-28 30-42Z',
  heart: 'M0 32C-34 6-34-26-14-28-5-29-1-22 0-17 1-22 5-29 14-28 34-26 34 6 0 32Z',
  club: 'M0-32a14 14 0 0 1 11 23A14 14 0 1 1 4 11c1 9 4 15 9 19h-26c5-4 8-10 9-19A14 14 0 1 1-11-9 14 14 0 0 1 0-32Z',
  diamond: 'M0-34 24 0 0 34-24 0Z',
}
const at = (d, x, y, k, fill, o = 1) => `<path d="${d}" transform="translate(${x} ${y}) scale(${k})" fill="${fill}" fill-opacity="${o}"/>`
const ogee = (x, y, w, h) =>
  `M${x} ${y - h}C${x + w * 0.2} ${y - h * 0.55} ${x + w} ${y - h * 0.5} ${x + w} ${y}C${x + w} ${y + h * 0.5} ${x + w * 0.2} ${y + h * 0.55} ${x} ${y + h}C${x - w * 0.2} ${y + h * 0.55} ${x - w} ${y + h * 0.5} ${x - w} ${y}C${x - w} ${y - h * 0.5} ${x - w * 0.2} ${y - h * 0.55} ${x} ${y - h}Z`
let g = `<rect width="${T}" height="${T}" fill="#4a1a27"/>`
const cells = [
  [T / 2, T / 2, 'spade'],
  [0, 0, 'diamond'],
  [T, 0, 'diamond'],
  [0, T, 'diamond'],
  [T, T, 'diamond'],
]
for (const [x, y, s] of cells) {
  g += `<path d="${ogee(x, y, T / 2, T / 2)}" fill="none" stroke="#2a2f4c" stroke-width="20"/>`
  g += `<path d="${ogee(x, y, T / 2 - 1, T / 2 - 1)}" fill="none" stroke="#8a5a34" stroke-width="3" stroke-opacity=".75"/>`
  g += `<path d="${ogee(x, y, T * 0.36, T * 0.36)}" fill="#57202f" stroke="#73303c" stroke-width="5"/>`
  g += at(suit[s], x, y, 1.15, '#8a5a34', 0.85)
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2
    g += `<circle cx="${x + Math.cos(a) * T * 0.25}" cy="${y + Math.sin(a) * T * 0.25}" r="7" fill="#3a4368"/>`
  }
}
for (const [x, y, s] of [
  [T / 2, 0, 'heart'],
  [T / 2, T, 'heart'],
  [0, T / 2, 'club'],
  [T, T / 2, 'club'],
])
  g += at(suit[s], x, y, 0.62, '#7d3a3f')
// Wool: every pixel is nudged a little so flat shapes look woven.
const flat = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${T}" height="${T}">${g}</svg>`)).blur(0.8).removeAlpha().raw().toBuffer()
let seed = 7
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
for (let y = 0; y < T; y++)
  for (let x = 0; x < T; x++) {
    const k = 0.8 + rnd() * 0.32 + ((x + (y % 2)) % 3 === 0 ? -0.1 : 0.04)
    for (let c = 0; c < 3; c++) flat[(y * T + x) * 3 + c] = Math.min(255, flat[(y * T + x) * 3 + c] * k)
  }
await sharp(flat, { raw: { width: T, height: T, channels: 3 } }).webp({ quality: 74, effort: 6 }).toFile('public/art/carpet.webp')
writeFileSync('art/render/done', '')
