// Puts the newest pictures of one kind side by side: node e2e/sheet.mjs <start of name> <width each> <out>
import { readdirSync, statSync } from 'node:fs'
import sharp from 'sharp'
const [start, w = '390', out = 'sheet', n = '5'] = process.argv.slice(2)
const D = 'e2e/out/'
const f = readdirSync(D).filter((x) => x.startsWith(start) && x.endsWith('.png')).sort((a, b) => statSync(D + b).mtimeMs - statSync(D + a).mtimeMs).slice(0, +n).sort()
const a = await Promise.all(f.map((x) => sharp(D + x).resize(+w).toBuffer()))
const h = (await sharp(a[0]).metadata()).height
const wide = h < +w
const cols = wide ? 2 : a.length
await sharp({ create: { width: +w * cols, height: h * Math.ceil(a.length / cols), channels: 3, background: '#000' } }).composite(a.map((input, i) => ({ input, left: (i % cols) * +w, top: Math.floor(i / cols) * h }))).jpeg({ quality: 88 }).toFile(`${D}${out}.jpg`)
console.log(f.join(' '))
