// Takes the pictures for the home page and link previews out of a real game. Needs the development server.
import sharp from 'sharp'
import { launch, Player, SCREENS } from '../e2e/lib.mjs'
const b = await launch()
const p = await new Player(b, 'http://localhost:5181', 'Rugved').open(SCREENS.wide)
await p.create({ Seats: '7' })
await p.page.waitForFunction(() => window.room && !document.querySelector('.room-wait'), null, { timeout: 60000 })
for (let i = 0; i < 6; i++) await p.page.getByRole('button', { name: 'Add computer' }).click(), await p.page.waitForTimeout(150)
await p.page.waitForTimeout(3000)
await p.page.getByRole('button', { name: 'Deal the cards' }).click()
const snap = (w, h, shift, zoom = 1) =>
  p.page.evaluate(([w, h, shift, zoom]) => {
    const r = window.room
    const old = { ...r.size }
    r.gl.setPixelRatio(1)
    r.gl.setSize(w, h, false)
    r.camera.aspect = w / h
    r.camera.zoom = zoom
    r.camera.setViewOffset(w, h, w * shift, 0, w, h)
    r.camera.updateProjectionMatrix()
    const d = r.shot()
    r.camera.clearViewOffset()
    r.camera.zoom = 1
    r.resize(old.w, old.h)
    return d
  }, [w, h, shift, zoom])
const save = async (d, to, q = 82) => sharp(Buffer.from(d.split(',')[1], 'base64')).webp({ quality: q }).toFile(to)
let n = 0
let last = ''
const cells = []
for (let i = 0; i < 2600 && n < 12; i++) {
  if (p.you?.legal) await p.act('call').catch(() => {})
  const h = p.hand
  const good = h && h.board.length >= 3 && h.status === 'betting' && p.you.cards && !p.you.legal
  const key = h ? `${h.no}.${h.street}` : ''
  if (good && key !== last) {
    last = key
    await p.page.waitForTimeout(500)
    const d = await snap(2560, 1440, 0.12)
    await save(d, `e2e/out/still-${n}.webp`, 90)
    await save(await snap(1500, 1180, 0, 1), `e2e/out/still-${n}-s.webp`, 90)
    cells.push({ input: await sharp(`e2e/out/still-${n}.webp`).resize(640, 360).toBuffer(), left: (n % 3) * 640, top: Math.floor(n / 3) * 360 })
    n++
  }
  await p.page.waitForTimeout(40)
}
await sharp({ create: { width: 1920, height: 1440, channels: 3, background: '#000' } }).composite(cells).jpeg({ quality: 88 }).toFile('e2e/out/stills.jpg')
console.log(n, 'stills', p.errors)
await b.close()
