// Less common situations, in real browsers. Needs `npm run dev -- --port 5181` or BASE.
import { launch, Player, SCREENS } from './lib.mjs'
const base = process.env.BASE ?? 'http://localhost:5181'
const b = await launch()
const ok = (c, w) => {
  if (!c) throw new Error(`FAILED: ${w}`)
  console.log(`ok  ${w}`)
}
try {
  const asha = await new Player(b, base, 'Asha').open(SCREENS.desktop)
  const code = await asha.create()
  const ravi = await (await new Player(b, base, 'Ravi').open(SCREENS.phone, { scale: 2 })).join(code)

  // The same browser opens the table again in a second window.
  const one = ravi.page
  const two = await ravi.ctx.newPage()
  two.setDefaultTimeout(8000)
  await two.goto(`${base}/t/${code}`)
  await two.getByText('You are already playing as Ravi in another window.').waitFor()
  await two.screenshot({ path: 'e2e/out/odd-busy.png' })
  ok(true, 'a second window asks before it takes the seat')
  await two.getByRole('button', { name: 'Play here instead' }).click()
  await one.getByRole('heading', { name: 'You are playing in another window' }).waitFor()
  ok(true, 'the seat moves to the second window and the first one says so')
  await one.screenshot({ path: 'e2e/out/odd-replaced.png' })
  await one.getByRole('button', { name: 'Play here instead' }).click()
  await two.getByRole('heading', { name: 'You are playing in another window' }).waitFor()
  await one.getByText('Waiting for Asha to start.').waitFor()
  ok(true, 'and can be taken back')

  // Two people sharing one computer.
  const three = await ravi.ctx.newPage()
  three.setDefaultTimeout(8000)
  await three.goto(`${base}/t/${code}`)
  await three.getByRole('button', { name: 'Join as someone else' }).click()
  await three.getByLabel('Your name').fill('Mina')
  await three.getByRole('button', { name: 'Sit down' }).click()
  await asha.until(() => asha.last.table.seats.filter(Boolean).length === 3)
  ok(asha.last.table.seats.filter(Boolean).every((s) => s.online), 'a second person can join from the same browser')
  await three.reload()
  await three.getByText('Waiting for Asha to start.').waitFor()
  await one.reload()
  await one.getByText('Waiting for Asha to start.').waitFor()
  for (const p of [one, three]) await p.locator('.is-hero .plate-name').waitFor({ state: 'attached' })
  const names = async (p) => p.evaluate(() => [...document.querySelectorAll('.is-hero .plate-name')].map((e) => e.textContent).join())
  ok((await names(one)) === 'You' && (await names(three)) === 'You' && asha.last.table.seats.filter(Boolean).length === 3, 'both windows keep their own seat after a refresh')

  // The host removes someone, and closes the table.
  await asha.page.getByRole('button', { name: 'Menu' }).click()
  await asha.page.getByRole('button', { name: 'Host controls' }).click()
  await asha.page.locator('.people li', { hasText: 'Mina' }).getByRole('button', { name: 'Remove' }).click()
  await asha.page.locator('.people li', { hasText: 'Mina' }).getByRole('button', { name: 'Remove' }).click()
  await three.getByRole('heading', { name: 'The host removed you from this table' }).waitFor()
  ok(true, 'the host can remove a player, who is told')
  await asha.page.getByRole('switch', { name: 'Close the table to new players' }).click()
  await asha.page.keyboard.press('Escape')
  const late = await new Player(b, base, 'Late').open(SCREENS.phone)
  await late.page.goto(`${base}/t/${code}`)
  await late.page.getByText('The host has closed this table to new players. You can watch.').waitFor()
  ok(true, 'a closed table lets newcomers watch only')

  // Wrong codes.
  await late.page.goto(`${base}/t/ZZZZZ9`)
  await late.page.getByRole('heading', { name: 'No table with this code' }).waitFor()
  await late.shot('odd-notfound')
  await late.page.goto(base)
  await late.page.getByLabel('Have a table code?').fill('ab')
  await late.page.getByRole('button', { name: 'Join', exact: true }).click()
  await late.page.getByText('A table code has 6 letters and numbers').waitFor()
  await late.page.getByRole('button', { name: 'Start a table' }).click()
  await late.page.getByText('Type your name first').waitFor()
  ok(true, 'wrong or missing codes and names are explained')

  // Leaving by the back button and returning from the home page.
  await ravi.page.goto(base)
  await ravi.page.getByRole('button', { name: /Go back to table/ }).click()
  await ravi.page.getByText('Waiting for Asha to start.').waitFor()
  ok(true, 'the home page offers the way back to your table')
  console.log('errors:', [...asha.errors, ...ravi.errors, ...late.errors])
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
}
await b.close()
