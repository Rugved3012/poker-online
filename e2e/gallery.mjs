// Pictures of the table at many sizes and seat counts, from one table each: node e2e/gallery.mjs [name...]
import { launch, Player, SCREENS } from './lib.mjs'
const want = process.argv.slice(2)
const b = await launch()
const base = process.env.BASE ?? 'http://localhost:5181'
for (const seats of ['9', '6', '4', '2']) {
  const p = await new Player(b, base, 'Rugved').open(SCREENS.phone, { scale: 1.5 })
  await p.create({ Seats: seats })
  for (let i = 1; i < +seats; i++) {
    await p.page.getByRole('button', { name: 'Add computer' }).click()
    await p.until(() => p.last.table.seats.filter(Boolean).length > i)
  }
  await p.page.getByRole('button', { name: 'Deal the cards' }).click()
  // Get to a flop with chips in the middle and on the table.
  for (let i = 0; i < 60; i++) {
    await p.until(() => p.you.legal || p.you.canAdd === 2000, 90000)
    if (!p.you.legal) {
      await p.page.getByRole('button', { name: /more chips/ }).click()
      await p.until(() => !p.you.canAdd)
      continue
    }
    if (p.hand.board.length >= 3 && p.hand.pots.length) break
    await p.act('call')
  }
  for (const [name, size] of Object.entries(SCREENS)) {
    if (want.length && !want.includes(name)) continue
    await p.size(size)
    await p.shot(`g-${name}-${seats}`)
  }
  if (p.errors.length) console.log(p.errors)
  await p.ctx.close()
}
await b.close()
