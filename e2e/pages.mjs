import { launch, SCREENS, OUT } from './lib.mjs'
const b = await launch()
for (const [n, s] of Object.entries(SCREENS)) {
  if (process.argv[2] && !process.argv.slice(2).includes(n)) continue
  const c = await b.newContext({ viewport: s, deviceScaleFactor: s.width < 900 ? 2 : 1 })
  const p = await c.newPage()
  p.on('console', (m) => m.type() === 'error' && console.log(n, m.text()))
  await p.goto(process.env.BASE ?? 'http://localhost:5181')
  await p.waitForTimeout(2200)
  const wide = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  if (wide) console.log(n, 'is wider than the screen')
  await p.screenshot({ path: `${OUT}/home-${n}.png`, fullPage: true })
  await c.close()
}
await b.close()
