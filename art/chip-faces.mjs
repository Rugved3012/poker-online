// Draws the printed chip faces and edges that art/chips.py wraps round the 3D chips.
import { readFileSync, mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

export const CHIPS = [
  ['1', '#ddd5c3', '#3d5a8c'],
  ['5', '#a81f2b', '#efe6d2'],
  ['25', '#1f55a8', '#efe6d2'],
  ['100', '#1d1b1c', '#e9dfc8'],
  ['500', '#5b2a86', '#f0d9a0'],
  ['1K', '#d5791c', '#2a2320'],
  ['5K', '#b5477a', '#f4ead6'],
  ['25K', '#17786f', '#f1c766'],
  ['100K', '#c9a03d', '#5a1420'],
]
mkdirSync('art/render/tex', { recursive: true })
const font = readFileSync('node_modules/@fontsource-variable/besley/files/besley-latin-wght-normal.woff2').toString('base64')
const S = 1024
const P = (r, a) => [S / 2 + r * Math.cos(a), S / 2 + r * Math.sin(a)]
const SPOTS = 6
const HALF = 0.2 // half width of a spot, in radians

const wedge = (r0, r1, a0, a1) => {
  const [x0, y0] = P(r1, a0), [x1, y1] = P(r1, a1), [x2, y2] = P(r0, a1), [x3, y3] = P(r0, a0)
  return `M${x0} ${y0}A${r1} ${r1} 0 0 1 ${x1} ${y1}L${x2} ${y2}A${r0} ${r0} 0 0 0 ${x3} ${y3}Z`
}
const face = (label, base, spot) => {
  const R = S / 2
  let g = `<rect width="${S}" height="${S}" fill="${base}"/>`
  for (let i = 0; i < SPOTS; i++) {
    const a = (i / SPOTS) * Math.PI * 2 + Math.PI / 6
    g += `<path d="${wedge(R * 0.73, R * 1.05, a - HALF, a + HALF)}" fill="${spot}"/>`
    g += `<path d="${wedge(R * 0.73, R * 1.05, a - 0.055, a + 0.055)}" fill="${base}"/>`
  }
  g += `<circle cx="${R}" cy="${R}" r="${R * 0.69}" fill="none" stroke="${spot}" stroke-opacity=".55" stroke-width="7"/>`
  g += `<circle cx="${R}" cy="${R}" r="${R * 0.62}" fill="#f3ead8"/>`
  g += `<circle cx="${R}" cy="${R}" r="${R * 0.57}" fill="none" stroke="${base}" stroke-width="9"/>`
  const size = label.endsWith('K') ? { 2: 330, 3: 246, 4: 192 }[label.length] : { 1: 470, 2: 400, 3: 300 }[label.length]
  g += `<text x="${R}" y="${R}" dy=".355em" text-anchor="middle" font-family="B" font-weight="800" font-size="${size}" letter-spacing="-8" fill="#231a16">${label}</text>`
  return g
}
const edge = (base, spot) => {
  let g = `<rect width="2048" height="64" fill="${base}"/>`
  for (let i = 0; i < SPOTS; i++) {
    const c = ((i / SPOTS) + 1 / 12) * 2048
    const w = (HALF / (Math.PI * 2)) * 2048
    g += `<rect x="${c - w}" width="${2 * w}" height="64" fill="${spot}"/><rect x="${c - 18}" width="36" height="64" fill="${base}"/>`
  }
  return g
}
const dealer = () => {
  const R = S / 2
  return `<rect width="${S}" height="${S}" fill="#f7f1e4"/>
  <circle cx="${R}" cy="${R}" r="${R * 0.8}" fill="none" stroke="#7a1b28" stroke-width="26"/>
  <text x="${R}" y="${R}" dy=".355em" text-anchor="middle" font-family="B" font-weight="900" font-size="640" fill="#7a1b28">D</text>`
}

const b = await chromium.launch({ channel: 'chrome' })
const shot = async (svg, w, h, file) => {
  const p = await b.newPage({ viewport: { width: w, height: h } })
  await p.setContent(`<style>@font-face{font-family:B;src:url(data:font/woff2;base64,${font});font-weight:400 900}*{margin:0}</style><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${svg}</svg>`)
  await p.evaluate(() => document.fonts.load('800 100px B').then(() => document.fonts.ready))
  await p.screenshot({ path: file })
  await p.close()
}
for (const [i, [label, base, spot]] of CHIPS.entries()) {
  await shot(face(label, base, spot), S, S, `art/render/tex/face${i}.png`)
  await shot(edge(base, spot), 2048, 64, `art/render/tex/edge${i}.png`)
}
await shot(dealer(), S, S, 'art/render/tex/face9.png')
await shot('<rect width="2048" height="64" fill="#efe7d6"/>', 2048, 64, 'art/render/tex/edge9.png')
await b.close()
