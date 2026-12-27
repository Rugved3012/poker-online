# Poker Online

No-limit Texas Hold'em for friends, on any phone or computer. Open a table, send the link, play.

**Play chips only.** No money goes in or out, and there is nothing to buy.

![A table on a computer](previews/desktop-turn.jpg)

<img src="previews/phone-turn.jpg" width="240" alt="A table on a phone"> <img src="previews/phone-sideways.jpg" width="520" alt="A table on a phone held sideways">

## Play on this computer

You need [Node.js](https://nodejs.org) 22.19 or newer.

```powershell
npm install
```

```powershell
npm run play
```

The game opens in your browser. The window also shows an address such as `http://192.168.1.8:4173`;
phones and computers on the same Wi-Fi can open that address and join. If Windows asks about
network access, choose "Private networks". Press Ctrl+C to stop.

Nobody around? Open a table and press "Add computer" to play against computer players.

## Put it on the internet

The site is made for [Cloudflare Workers](https://developers.cloudflare.com/workers/) with
[Durable Objects](https://developers.cloudflare.com/durable-objects/). Their free plan covers it, and
Cloudflare says no payment card is needed. You need a free Cloudflare account. Sign in once, which
opens a browser window:

```powershell
npx cf auth login
```

Then publish, now and after every change:

```powershell
npm run deploy
```

At the end it prints the public address, something like `https://poker-online.<your-name>.workers.dev`.

What the free plan allows, checked on Cloudflare's own pages on 27 December 2026:

| Limit per day | Free plan | What it means here |
| --- | --- | --- |
| Rows written | 100,000 | About 50 per hand, so roughly 2,000 hands |
| Requests | 100,000 | 20 live messages count as one, so far more than the hands above |
| Object time | 13,000 GB-s | About 28 hours of tables being busy; waiting tables sleep and cost nothing |

When a limit is reached the tables stop until midnight UTC. Nothing is charged.

Why not the others: Render's free servers fall asleep after 15 minutes and lose what they had stored,
and Vercel's free plan ends every live connection after five minutes.

## Tests

| Command | What it does |
| --- | --- |
| `npm test` | Rules, side pots, table, secrecy and layout tests. About half a minute. |
| `npm run typecheck` | Type check. |
| `npm run build` | Type check and production build. |
| `npm run test:browsers` | Five separate Chrome windows play a real table. About ten minutes, because it waits for a natural split pot. `FAST=1` skips that wait. |
| `node e2e/panels.mjs` | With `npm run dev -- --port 5181` running: opens every page and panel at 12 screen sizes and looks for anything cut off or out of reach. |
| `node e2e/odd.mjs` | Also with the dev server running: the same seat in two windows, removing a player, a closed table, wrong codes. |

What the tests cover:

- **Hand ranking**: all 2,598,960 five-card hands counted against the known totals, and 30,000 random
  seven-card pairs compared with a second, separately written method.
- **Pots**: 5,000 random cases compared with building the pots one chip at a time.
- **Whole games**: 30,000 random hands, plus 1,500 hands at a live table with people coming, going and
  the server restarting. The number of chips is checked after every step.
- **Secrecy**: every message sent to every browser over 400 random hands is searched for cards that
  browser may not see. A second test swaps all hidden cards and checks that not one byte of what a
  player receives changes. The browser rehearsal repeats the check on real network traffic.

## How it is kept fair

- One server object per table holds the deck and makes every decision. Browsers only send wishes.
- The deck is shuffled with the platform's cryptographic random generator, with no bias.
- A player's browser is sent its own two cards, the cards lying face up, and nothing else. The view for
  each player is built field by field in `server/room.ts`, so a secret cannot slip in by accident.
- Beaten hands that are not shown stay secret.
- Computer players get exactly what a person in that seat would see.
- Friends who talk to each other outside the game can still cheat, as at any table.

## House rules

- The big blind always moves on one player; when someone leaves, the small blind or the button can be
  "dead" for a hand, as in card rooms.
- A raise must be at least the size of the last one. A shorter all-in does not let players who already
  acted raise again, unless several of them add up to a full raise.
- Extra chips of a split pot go to the first winners left of the button.
- The last player to bet or raise on the river shows first. Later hands are shown only if they can win.
- Everyone has the table's time to act plus 30 seconds of extra time, which slowly refills.
- Out of time means check if free, otherwise fold. Twice in a row, or once while disconnected, and the
  player sits out until they return.
- A disconnected player's seat is kept for ten minutes and the chips for as long as the table exists.
  A table nobody visits for a day is deleted.
- New players wait for the big blind or pay it to come in sooner.

## Changing the name

Edit `APP_NAME` in `shared/config.ts`. For the icon label on a phone also change
`public/manifest.webmanifest`, and for the web address the `name` in `cloudflare.config.ts`. Then run
`node art/share.mjs` with the site running to refresh the link preview picture.

## Where things are

| Folder | Contents |
| --- | --- |
| `shared/` | Cards, hand ranking, pots, the hand itself, blinds, messages. No network, no screen. |
| `server/` | `room.ts` is the table. `worker.ts` connects it to Cloudflare. `bot.ts` is the computer players. |
| `src/` | The website. `scene.ts` turns server messages into animation, `ui/layout.ts` places everything. |
| `art/` | Blender and drawing scripts that made the pictures in `public/art`. `sh art/build.sh` remakes them. |
| `test/`, `e2e/` | Tests without and with browsers. |

Everything you see and hear was made for this project: the table and chips were modelled and rendered,
the cards drawn, the sounds generated in the browser. The fonts (Besley and Archivo, SIL Open Font
License) and icons (Phosphor, MIT) are free to use.
