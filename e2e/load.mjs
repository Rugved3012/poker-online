// How much is loaded and how long it takes, on a normal and on a slow connection.
import { launch, Player, SCREENS } from './lib.mjs'
const BASE = process.env.BASE ?? 'http://localhost:4199'
const b = await launch()
for (const [label, mbit, size] of [['fast', 0, SCREENS.laptop], ['20 Mbit phone', 20, SCREENS.phone]]) {
  const p = await new Player(b, BASE, 'Rugved').open(size, { scale: 2 })
  const cdp = await p.ctx.newCDPSession(p.page)
  await cdp.send('Network.enable')
  let bytes = 0
  cdp.on('Network.loadingFinished', (e) => (bytes += e.encodedDataLength))
  if (mbit) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: (mbit * 1e6) / 8, uploadThroughput: 1e6 })
  const t = Date.now()
  await p.page.goto(BASE)
  await p.page.getByLabel('Your name').fill('Rugved')
  const home = Date.now() - t
  const homeBytes = bytes
  await p.page.waitForTimeout(2500)
  const t1 = Date.now()
  await p.page.getByRole('button', { name: 'Start a table' }).click()
  await p.page.waitForFunction(() => document.querySelector('.room canvas') && !document.querySelector('.room-wait'), null, { timeout: 90000 })
  const room = Date.now() - t1
  const roomBytes = bytes
  for (let i = 0; i < 5; i++) await p.page.getByRole('button', { name: 'Add computer' }).click(), await p.page.waitForTimeout(100)
  await p.page.waitForLoadState('networkidle').catch(() => {})
  await p.page.waitForTimeout(3000)
  // Pictures per second while everybody is seated.
  const fps = await p.page.evaluate(() => new Promise((r) => { let n = 0; const t = performance.now(); const f = () => (++n, performance.now() - t > 3000 ? r(Math.round(n / 3)) : requestAnimationFrame(f)); requestAnimationFrame(f) }))
  console.log(`${label}: home ${home} ms (${(homeBytes / 1e6).toFixed(1)} MB), table ready ${room} ms after pressing start (${(roomBytes / 1e6).toFixed(1)} MB), with five more people ${(bytes / 1e6).toFixed(1)} MB, ${fps} pictures a second, errors ${p.errors.length} ${p.errors[0] ?? ''}`)
  await p.ctx.close()
}
await b.close()
