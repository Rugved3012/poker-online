# Poker Online

No-limit Texas Hold'em for friends in a real-looking 3D card room, on any phone or computer. A dealer
deals the cards by hand, your friends sit round the table as real-looking people, and everybody pushes
their own chips. Open a table, send the link, play.

**[Take a seat in your browser →](https://poker-online-xi.vercel.app)** No download, no account.

Project 13/60 · Built by [Nikita Kaner](https://github.com/nikitaa679) and [Rugved Korhale](https://github.com/Rugved3012)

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

## Play against computers

Choose "With computers" on the home page, pick one to eight opponents and how good they are, and press
"Deal me in". There is no clock while you are the only person at the table, and after folding "Next hand"
skips the rest. The level can be changed during the game under Host controls. At a table with friends,
"Add computer" fills empty chairs.

| Level | How it plays |
| --- | --- |
| Easy | Calls a lot, rarely raises, misjudges hands. |
| Normal | Sensible and a little predictable. |
| Hard | Position, pot odds, likely hands of the others, well-timed bluffs. |

Every level sees only what a person in that seat would see. Measured one against one with the same decks
dealt to both sides: Hard beats Normal by about 50 big blinds per 100 hands, Normal beats Easy by about 40.

## Put it on the internet

There are two ways. Both run the same table from `server/room.ts`.

### Vercel

`vercel.json` holds the settings, and every push to `main` publishes the site. The tables need a Redis store
that all copies of the server share. In the Vercel project open **Storage**, choose **Create Database**, then
**Upstash** and **Redis**, and connect it to this project. That sets `REDIS_URL` or `KV_URL`. Then deploy once more.
The store should be in the same region as the server (`regions` in `vercel.json`, Mumbai), because every move is saved there.
Without a store the pages load, but no table can be opened.

What Vercel does differently, and how the game deals with it:

- **Friends at one table can reach different copies of the server.** A table lives in Redis. A change is saved only
  when nobody else saved first, otherwise it is worked out again. Saving and announcing are one step, so every copy
  passes on the news in the same order (`server/hub.ts`, `vercel/redis.ts`).
- **Every connection is cut after five minutes.** The page opens the next one after three and a half and changes
  over while the first still works (`src/net.ts`).

`node e2e/vercel.mjs` runs this version on your own computer, spread over two copies of the server, with connections
cut after 40 seconds. Add `run` for the full rehearsal.

### Cloudflare

The site also runs on [Cloudflare Workers](https://developers.cloudflare.com/workers/) with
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

Why not Render: its free servers fall asleep after 15 minutes and lose what they had stored.

## Tests

| Command | What it does |
| --- | --- |
| `npm test` | Rules, side pots, table, secrecy and layout tests. About half a minute. |
| `npm run typecheck` | Type check. |
| `npm run build` | Type check and production build. |
| `npm run test:browsers` | Five separate Chrome windows play a real table. About ten minutes, because it waits for a natural split pot. `FAST=1` skips that wait. |
| `node e2e/vercel.mjs run` | The same rehearsal with the Vercel version, over two copies of the server. |
| `node e2e/long.mjs https://… 9` | Three people play nine minutes on a published site. Nobody may lose a connection or a move. |
| `node e2e/live.mjs https://…` | Opens a table on a published site and times the answers. |
| `node e2e/panels.mjs` | With `npm run dev -- --port 5181` running: opens every page and panel at 12 screen sizes and looks for anything cut off or out of reach. |
| `node e2e/solo.mjs desktop 5 Hard` | With the dev server running: a game against computers from the home page on. |
| `node e2e/odd.mjs` | Also with the dev server running: the same seat in two windows, removing a player, a closed table, wrong codes. |

What the tests cover:

- **Shared tables**: 60 hands at one table over three copies of the server with uneven delays and changing
  connections. Every log line must arrive once and in order, and no move may get lost.
- **Hand ranking**: all 2,598,960 five-card hands counted against the known totals, and 30,000 random
  seven-card pairs compared with a second, separately written method.
- **Pots**: 5,000 random cases compared with building the pots one chip at a time.
- **Whole games**: 30,000 random hands, plus 1,500 hands at a live table with people coming, going and
  the server restarting. The number of chips is checked after every step.
- **Secrecy**: every message sent to every browser over 400 random hands is searched for cards that
  browser may not see. A second test swaps all hidden cards and checks that not one byte of what a
  player receives changes. The browser rehearsal repeats the check on real network traffic.

## How it is kept fair

- The server holds the deck and makes every decision. Browsers only send wishes.
- The deck is shuffled with the platform's cryptographic random generator, with no bias.
- A player's browser is sent its own two cards, the cards lying face up, and nothing else. The view for
  each player is built field by field in `server/room.ts`, so a secret cannot slip in by accident.
- Beaten hands that are not shown stay secret.
- Computer players get exactly what a person in that seat would see, at every level.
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
| `server/` | `room.ts` is the table. `worker.ts` connects it to Cloudflare. `hub.ts` shares it between copies of the server. `bot.ts` is the computer players. |
| `vercel/`, `api/` | The server for Vercel: connections and the Redis store. |
| `src/` | The website. `scene.ts` plays server messages one after another, `three/` is the 3D card room. |
| `art3d/` | Scripts that made the 3D files in `public/3d`. |
| `art/` | Scripts for the flat table in `public/art`, used when a device has no 3D. |
| `test/`, `e2e/` | Tests without and with browsers. |

## The 3D card room

| File | What it does |
| --- | --- |
| `src/three/cardroom.ts` | The director: who sits where, dealing, betting, folding, showing and paying. |
| `src/three/person.ts` | A person: recorded movement, head and eyes, reaching with a hand, faces, hair and skin. Your own body is one too, with only its arms shown. |
| `src/three/lens.ts` | The film camera: contact shadows, background blur, glow, colours and grain. |
| `src/three/props.ts` | Whisky glasses and the dealer's chip tray. |
| `src/three/places.ts` | Table size, camera and chairs for every screen shape. |
| `src/three/room.ts`, `cards3d.ts`, `chips3d.ts` | Room, table and lamp; cards; chips. |
| `src/ui/Stage3D.tsx` | Puts the room on the page, with a name plate for everybody. |

The first visit loads about 8 to 11 MB for the room. Each person at the table adds about 1.2 MB on a phone
and 2.2 MB on a computer, which gets sharper skin and cloth. After that it comes from the browser's own store. Phones draw
fewer pixels, and a device that cannot keep up gives up blur, sharpness, contact shadows and moving
shadows, in that order. A device without 3D gets the flat table
in `src/ui/Stage.tsx`.

How the 3D files are made (Blender 4.5 and Python with Pillow and NumPy; the downloads live in
`art3d/assets.local`, which is not in git):

1. `art3d/export_people.py` runs inside Blender, and so does `art3d/lounge.py` (the room with the bar and its light).
2. `art3d/code_room.py` (first in Blender, then in Python), `python art3d/skins.py` and `node art3d/pack3d.mjs`
   make the small files in `public/3d`.
3. `node art3d/deck.mjs` prints the deck, using the court cards in `art3d/cards`.
4. With `npm run dev -- --port 5181` running: `node art3d/portraits.mjs` photographs the characters and
   `node art3d/stills.mjs` takes pictures for the home page.

## Credits

Made by [Nikita Kaner](https://github.com/nikitaa679) and [Rugved Korhale](https://github.com/Rugved3012).

The people and their movements come from Microsoft's Rocketbox library (MIT licence) and the furniture and
materials from Poly Haven (public domain). The notices are in `public/licenses.txt` and must stay there.
The court cards, the card back, the emblem on the cloth and the dealer's uniform were painted for this game with Codex. The chips,
the number cards and the sounds are made by code in this project. The fonts (Besley and Archivo, SIL Open
Font License) and icons (Phosphor, MIT) are free to use.
