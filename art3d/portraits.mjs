// Photographs the characters for the picker. Needs the development server: node art3d/portraits.mjs
import { mkdirSync } from 'node:fs'
import sharp from 'sharp'
import { launch, Player, SCREENS } from '../e2e/lib.mjs'
const b = await launch()
const p = await new Player(b, 'http://localhost:5181', 'Rugved').open(SCREENS.laptop)
await p.create({ Seats: '2' })
await p.page.waitForFunction(() => window.room && !document.querySelector('.room-wait'), null, { timeout: 60000 })
await p.page.waitForTimeout(1500)
const all = await p.page.evaluate(async () => (await import('/src/three/portraits.ts')).portraits(window.room))
mkdirSync('public/3d/faces', { recursive: true })
for (const [id, d] of Object.entries(all)) await sharp(Buffer.from(d.split(',')[1], 'base64')).resize(320, 400).webp({ quality: 84 }).toFile(`public/3d/faces/${id}.webp`)
const list = Object.keys(all)
await sharp({ create: { width: 7 * 240, height: 600, channels: 3, background: '#000' } }).composite(await Promise.all(list.map(async (id, i) => ({ input: await sharp(`public/3d/faces/${id}.webp`).resize(240, 300).toBuffer(), left: (i % 7) * 240, top: Math.floor(i / 7) * 300 })))).jpeg({ quality: 90 }).toFile('e2e/out/faces.jpg')
console.log(list.length, 'portraits', p.errors)
await b.close()
