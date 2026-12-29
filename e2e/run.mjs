// The full rehearsal: the production build, five separate browsers, one table.
//   npm run test:browsers            everything (about ten minutes, it waits for a natural split pot)
//   FAST=1 npm run test:browsers     without waiting for the split pot
import { spawn, spawnSync } from 'node:child_process'
import { actor, launch, nextActor, Player, SCREENS } from './lib.mjs'

const PORT = 4199
const base = process.env.BASE ?? `http://localhost:${PORT}`
let server
const serve = async () => {
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort', '--logLevel', 'warn'], { stdio: 'inherit' })
  for (let i = 0; i < 100 && !(await fetch(base).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 200))
}
if (!process.env.BASE) {
  if (spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--logLevel', 'warn'], { stdio: 'inherit' }).status) process.exit(1)
  await serve()
}

const t0 = Date.now()
const say = (s) => console.log(`${String(Math.round((Date.now() - t0) / 1000)).padStart(4)}s  ${s}`)
const passed = []
const ok = (cond, what) => {
  if (!cond) throw new Error(`FAILED: ${what}`)
  passed.push(what)
  say(`ok  ${what}`)
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await launch()
const everyone = []
const person = async (name, size, opts) => {
  const p = await new Player(browser, base, name).open(size, opts)
  everyone.push(p)
  return p
}

/** Every chip at the table was bought at the table, whether it is in front of somebody or in the pot. */
const chipsAddUp = (p) => {
  const { scores: s, hand } = p.last.table
  return s.reduce((n, x) => n + x.chips, 0) + (hand?.total ?? 0) === s.reduce((n, x) => n + x.bought, 0)
}
const over = async (p, no) => p.until(() => p.hand && (p.hand.no > no || (p.hand.no === no && p.hand.status === 'done')), 90000, `for hand ${no} to end`)
const newHand = async (p, no) => p.until(() => p.hand?.no > no && p.hand.status === 'betting', 60000, `for the hand after ${no}`)

try {
  /* ---------- Getting together ---------- */
  const asha = await person('Asha', SCREENS.phone, { scale: 2 })
  const code = await asha.create({ Seats: '6', 'Starting chips': '1,000', 'Seconds to act': '15' })
  ok(/^[2-9A-Z]{6}$/.test(code), `a table opens with a code (${code})`)
  await asha.page.getByRole('button', { name: 'Invite', exact: true }).click()
  await asha.page.locator('.qr svg').waitFor()
  ok((await asha.page.locator('.big-code').innerText()).replace(' ', '') === code, 'the invite panel shows the code and a QR picture')
  await asha.shot('1-invite-phone')
  await asha.page.keyboard.press('Escape')

  const ravi = await (await person('Ravi', SCREENS.desktop)).join(code)
  const mina = await (await person('Mina', SCREENS.sideways, { scale: 2 })).join(code)
  // Joel types the code on the home page instead of opening the link.
  // Joel's tablet asks for less motion.
  const joel = await person('Joel', SCREENS.tablet, { reducedMotion: 'reduce' })
  await joel.page.goto(base)
  await joel.page.getByLabel('Have a table code?').fill(code.toLowerCase())
  await joel.page.getByRole('button', { name: 'Join', exact: true }).click()
  await joel.page.getByRole('button', { name: 'Take a seat' }).click()
  await joel.page.getByLabel('Your name').fill('Joel')
  await joel.page.getByRole('button', { name: 'Sit down' }).click()
  await joel.until(() => joel.you?.seat != null)
  const watcher = await person('Watcher', SCREENS.laptop)
  await watcher.page.goto(`${base}/t/${code}`)
  await watcher.until(() => watcher.last)
  const four = [asha, ravi, mina, joel]
  await asha.until(() => asha.last.table.seats.filter(Boolean).length === 4)
  ok(true, 'three friends join by link and by typed code, one person only watches')
  await asha.shot('2-lobby-phone')
  ok(!(await ravi.page.getByRole('button', { name: 'Deal the cards' }).isVisible()), 'only the host sees the start button')
  await asha.page.getByRole('button', { name: 'Deal the cards' }).click()
  await asha.until(() => asha.hand)

  /* ---------- One hand after another with uneven stacks ---------- */
  let a = await nextActor(four)
  await a.act('raise', 300)
  const caller = await nextActor(four)
  await caller.act('call')
  while (asha.hand.street === 'preflop') await (await nextActor(four)).act('fold')
  a = await nextActor(four)
  await a.act('raise', 200)
  const quitter = await nextActor(four)
  await quitter.act('fold')
  await over(asha, 1)
  ok(chipsAddUp(asha), 'hand 1: a raise, a call, two folds, a bet and a fold, and the chips add up')

  /* ---------- Refresh in the middle of a hand ---------- */
  await newHand(asha, 1)
  a = await nextActor(four)
  const before = { ...a.you }
  await a.page.reload()
  await a.until(() => a.frames.at(-1)?.all && a.you)
  ok(a.you.pid === before.pid && a.you.seat === before.seat && a.you.cards.join() === before.cards.join(), 'refreshing the page gives back the same seat, the same cards and the turn')
  await a.page.locator('.moves').waitFor()

  /* ---------- Everyone all in: side pots ---------- */
  // Over the internet the news that betting has ended takes a moment, so wait for one or the other.
  const betting = () => asha.hand.no === 2 && asha.hand.status === 'betting'
  while (betting()) {
    const p = actor(four)
    if (p) await p.act(p.you.legal.canRaise ? 'raise' : 'call', 'all')
    await pause(150)
  }
  await ravi.page.locator('.chance').first().waitFor()
  await pause(500)
  await Promise.all([ravi.shot('3-allin-desktop'), mina.shot('3-allin-sideways'), asha.shot('3-allin-phone'), joel.shot('3-allin-tablet')])
  ok(true, 'all four are all in, the hands are turned over and the chances are shown')
  await asha.until(() => asha.hand.awards.length || asha.hand.status === 'done', 30000)
  await ravi.page.locator('.caption').waitFor({ timeout: 30000 })
  await pause(450)
  await Promise.all([ravi.shot('4-win-desktop'), mina.shot('4-win-sideways'), asha.shot('4-win-phone'), joel.shot('4-win-tablet')])
  await over(asha, 2)
  const pots = asha.hand.awards
  ok(pots.length >= 2, `the all-in made ${pots.length} pots: ${pots.map((p) => `${p.amount} to ${p.winners.length} winner${p.winners.length > 1 ? 's' : ''}`).join(', ')}`)
  ok(chipsAddUp(asha), 'side pots: every chip is accounted for')

  /* ---------- Out of chips ---------- */
  await pause(1500)
  for (const p of four)
    if (p.you.stack === 0) {
      await p.page.getByRole('button', { name: /more chips/ }).click()
      await p.until(() => p.you.stack === 1000)
    }
  ok(four.every((p) => p.you.stack > 0), 'players without chips take a new stack')
  ok(chipsAddUp(asha), 'and the new chips are counted')

  /* ---------- A connection that drops ---------- */
  await newHand(asha, 2)
  const gone = (await nextActor(four)) === mina ? ravi : mina
  // Each browser hears about a new hand a moment apart, so note the cards of this hand, not the last.
  await gone.until(() => gone.hand.no === asha.hand.no && gone.you.cards)
  const goneNo = gone.hand.no
  const goneCards = gone.you.cards.join()
  const stay = four.filter((p) => p !== gone)
  await gone.page.close()
  await stay[0].until(() => stay[0].last.table.seats.find((s) => s?.name === gone.name).online === false)
  ok(true, `${gone.name} closes the browser in the middle of a hand and the others see it`)
  await stay[0].page.locator('.off').first().waitFor()
  await gone.newPage()
  await gone.page.goto(`${base}/t/${code}`)
  await gone.until(() => gone.you)
  ok(gone.hand.no === goneNo && gone.you.cards?.join() === goneCards && gone.you.seat !== null, 'opening the link again returns the same seat and the same cards')

  // Now without coming back in time.
  const lost = await nextActor(four)
  const no = asha.hand.no
  const rest = four.filter((p) => p !== lost)
  const lostName = lost.name
  await lost.page.close()
  const left = Date.now()
  await rest[0].until(() => rest[0].last.table.seats.find((s) => s?.name === lostName).out, 60000)
  say(`    ${lostName} was away and was folded after ${Math.round((Date.now() - left) / 1000)} seconds`)
  ok(rest[0].last.table.seats.find((s) => s?.name === lostName).folded, 'a player who stays away is folded and sits out')
  while (asha.hand.no === no && (lost === asha ? ravi : asha).hand.status === 'betting') {
    const p = actor(rest)
    if (p) await p.act(p.you.legal.canCheck ? 'check' : 'call')
    else await pause(100)
    if ((lost === asha ? ravi : asha).hand.no !== no) break
  }
  await lost.newPage()
  await lost.page.goto(`${base}/t/${code}`)
  await lost.until(() => lost.you)
  await lost.until(() => lost.last.table.seats[lost.you.seat].out === false)
  await lost.until(() => lost.hand?.status === 'betting' && lost.you.cards, 60000)
  ok(true, 'and is dealt in again after coming back')

  /* ---------- Running out of time ---------- */
  const slow = await nextActor(four)
  const start = Date.now()
  const n = slow.hand.no
  await slow.page.locator('.turnbar[data-extra=true]').waitFor({ timeout: 30000 })
  await slow.shot('5-extra-time')
  await asha.until(() => asha.frames.some((f) => f.t === 'up' && f.log.some((l) => l.text.startsWith(slow.name) && l.text.includes('out of time'))), 70000)
  const took = Math.round((Date.now() - start) / 1000)
  ok(took >= 40 && took <= 55, `doing nothing for 15 seconds plus the extra 30 folds the hand (${took} seconds)`)
  void n

  /* ---------- The server stops and starts again ---------- */
  if (server) {
    const p = await nextActor(four)
    for (const q of four) await q.until(() => q.hand.no === asha.hand.no)
    const held = four.map((q) => q.you.cards?.join())
    const handNo = asha.hand.no
    const counts = four.map((q) => q.frames.length)
    server.kill()
    await p.page.locator('.lost').waitFor()
    await pause(2500)
    await serve()
    for (const [i, q] of four.entries()) await q.until(() => q.frames.slice(counts[i]).some((f) => f.t === 'up' && f.all && f.you), 40000)
    ok(asha.hand.no === handNo && four.every((q, i) => q.you.cards?.join() === held[i]), 'the server restarts in the middle of a hand: everyone reconnects alone, same hand, same cards')
    await p.page.locator('.lost').waitFor({ state: 'detached' })
  }

  /* ---------- Keyboard only ---------- */
  {
    let key = null
    for (let i = 0; i < 60 && !key; i++) {
      const p = await nextActor(four)
      if (p === ravi && p.you.legal.canRaise) {
        await p.page.locator('.moves').waitFor()
        const { minTo } = p.you.legal
        await p.page.keyboard.press('ArrowUp')
        await p.page.keyboard.press('ArrowUp')
        await p.page.keyboard.press('ArrowDown')
        await p.page.keyboard.press('Enter')
        await p.until(() => !p.you.legal)
        key = { minTo, bet: p.last.table.seats[p.you.seat].bet || p.frames.findLast((f) => f.t === 'up' && f.ev.some((e) => e.e === 'act')).ev.find((e) => e.e === 'act').bet }
      } else await p.act(p.you.legal.canCheck ? 'check' : 'call')
    }
    ok(key && key.bet === key.minTo + 20, `arrow keys and Enter place a bet of exactly the chosen size (${key?.bet})`)
    while (!actor(four) || actor(four) !== ravi) {
      const p = await nextActor(four)
      if (p === ravi) break
      await p.act(p.you.legal.canCheck ? 'check' : 'call')
    }
    await ravi.page.locator('.moves').waitFor()
    const t = `${ravi.hand.no}.${ravi.hand.turn}`
    await ravi.page.keyboard.press('c')
    await ravi.until(() => `${ravi.hand.no}.${ravi.hand.turn}` !== t || !ravi.you.legal)
    ok(true, 'the C key checks or calls')
  }

  /* ---------- A click for the wrong moment, and rude messages ---------- */
  const talker = await nextActor(four)
  const quiet = four.find((p) => p !== talker)
  const turn = asha.hand.turn
  await quiet.page.evaluate(
    async ([c, tok, no, t]) => {
      const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/tables/${c}/live`)
      await new Promise((r) => (ws.onopen = r))
      const bad = ['garbage', '{}', '{"t":"act"}', JSON.stringify({ t: 'act', hand: no, turn: t, kind: 'fold' }), JSON.stringify({ t: 'kick', pid: 'p1' }), JSON.stringify({ t: 'start' })]
      for (const m of bad) ws.send(m)
      await new Promise((r) => setTimeout(r, 400))
      ws.close()
      return tok
    },
    [code, '', asha.hand.no, turn],
  )
  ok(asha.hand.turn === turn && asha.last.table.seats.filter(Boolean).length === 4, 'a stranger’s messages change nothing')

  /* ---------- Chat ---------- */
  await ravi.page.getByLabel('Message to the table').fill('Good luck <b>all</b>')
  await ravi.page.keyboard.press('Enter')
  await asha.page.locator('.plate-talk').waitFor()
  ok((await asha.page.locator('.plate-talk').innerText()) === 'Good luck <b>all</b>', 'chat appears above the seat, as plain text')
  await asha.shot('6-chat-phone')

  /* ---------- Playing on until a pot is split ---------- */
  let split = false
  let hands = 0
  const passive = async (stop, limit) => {
    const until = Date.now() + limit
    while (Date.now() < until && !stop()) {
      const p = actor(four)
      if (p) {
        await p.act(p.you.legal.canCheck ? 'check' : 'call').catch((e) => {
          if (p.you?.legal) throw e
        })
        continue
      }
      for (const q of four)
        if (q.you && !q.you.legal && q.last.table.seats[q.you.seat]?.out) await q.page.getByRole('button', { name: 'Deal me in' }).click({ timeout: 1500 }).catch(() => {})
        else if (q.you?.stack === 0 && q.you.canAdd && !q.you.adding && (!q.hand || q.hand.status === 'done')) await q.page.getByRole('button', { name: /more chips/ }).click({ timeout: 1500 }).catch(() => {})
      await pause(60)
    }
  }
  const seenSplit = () => {
    const f = asha.frames.findLast((x) => x.t === 'up' && x.table.hand?.awards.some((w) => w.winners.length > 1))
    if (f && !split) split = f.table.hand.awards.find((w) => w.winners.length > 1)
    return !!split
  }
  if (!process.env.FAST) {
    const from = asha.hand.no
    await passive(seenSplit, 25 * 60_000)
    hands = asha.hand.no - from
    ok(split && split.winners.reduce((s, w) => s + w.amount, 0) === split.amount, `after ${hands} more hands a pot of ${split.amount} is split: ${split.winners.map((w) => w.amount).join(' and ')} with ${split.hand.toLowerCase()}`)
    await pause(500)
    await ravi.shot('7-split-desktop')
  } else await passive(() => asha.hand.no >= 6 && asha.hand.status === 'done', 240_000)
  // The split may have come up in an earlier hand, so this one is played to its end first.
  await passive(() => asha.hand.status === 'done', 120_000)
  await over(asha, asha.hand.no)
  ok(chipsAddUp(asha), 'the chips still add up')

  /* ---------- Leaving ---------- */
  await joel.page.getByRole('button', { name: 'Menu' }).click()
  await joel.page.getByRole('button', { name: 'Leave the table' }).click()
  await joel.page.locator('.sheet').getByRole('button', { name: 'Leave the table' }).click()
  await asha.until(() => !asha.last.table.seats.some((s) => s?.name === 'Joel'), 60000)
  ok(true, 'Joel leaves and his seat is free')

  /* ---------- What each browser was really sent ---------- */
  let looked = 0
  const holes = new Map() // hand -> name -> cards, from each player's own private messages
  for (const p of four)
    for (const f of p.frames)
      if (f.t === 'up' && f.you?.cards && f.table.hand) {
        const h = holes.get(f.table.hand.no) ?? holes.set(f.table.hand.no, new Map()).get(f.table.hand.no)
        h.set(p.name, f.you.cards)
      }
  const boards = new Map()
  for (const p of everyone) for (const f of p.frames) if (f.t === 'up' && f.table.hand) if ((boards.get(f.table.hand.no)?.length ?? 0) < f.table.hand.board.length) boards.set(f.table.hand.no, f.table.hand.board)
  for (const p of everyone) {
    // Cards this browser has already seen turned over. A winner who shows and then leaves the seat
    // is still named in the result, so what was once face up counts as face up until the next hand.
    let up = new Set()
    let upNo = 0
    for (const f of p.frames) {
      if (f.t !== 'up' || !f.table.hand) continue
      const { no, board } = f.table.hand
      const text = JSON.stringify([f.table, f.you, f.ev])
      if (no !== upNo) {
        up = new Set()
        upNo = no
      }
      for (const c of [...board, ...f.table.seats.flatMap((s) => s?.cards ?? [])]) up.add(c)
      for (const [name, cards] of holes.get(no) ?? [])
        for (const c of cards) {
          looked++
          if (name !== p.name && !up.has(c) && text.includes(`"${c}"`)) throw new Error(`FAILED: ${p.name} was sent ${name}'s hidden ${c} in hand ${no}`)
        }
      for (const c of boards.get(no) ?? []) if (!up.has(c) && !(f.you?.cards ?? []).includes(c) && text.includes(`"${c}"`)) throw new Error(`FAILED: ${p.name} was sent ${c} before it was dealt`)
    }
  }
  ok(looked > 1000, `${looked} checks of real network traffic over ${holes.size} hands: nobody was sent a hidden or coming card`)
  const errors = everyone.flatMap((p) => p.errors)
  ok(errors.length === 0, `no errors in any browser${errors.length ? `: ${errors.join('; ')}` : ''}`)
  console.log(`\nAll ${passed.length} checks passed in ${Math.round((Date.now() - t0) / 60000)} minutes.`)
} catch (e) {
  console.error(`\n${e.stack}`)
  for (const p of everyone) await p.shot(`fail-${p.name}`).catch(() => {})
  console.error(everyone.flatMap((p) => p.errors))
  // What happened at the table, as the host's browser was told.
  const lines = new Map(everyone[0]?.frames.filter((f) => f.t === 'up').flatMap((f) => f.log.map((l) => [l.id, l.text])))
  console.error([...lines.values()].slice(-45).join('\n'))
  process.exitCode = 1
} finally {
  await browser.close()
  server?.kill()
}
