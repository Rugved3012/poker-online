# Notes for whoever continues this project (Claude, Codex or a person)

Owner: Rugved. He gives short, sometimes dictated messages and prefers plain words and finished, checked results.

## Rules
- Play chips only. Never add real money, deposits, cash-out or payments.
- Hidden cards must never reach a browser that may not see them. All views are built in `server/room.ts`
  (`tableView` is public, `youView` is private). Never send the raw state. Keep the secrecy tests passing.
- No "Co-Authored-By" lines in commits. This repository commits as `Rugved3012` with the GitHub no-reply address.
- Never write his private email address anywhere.
- Ask him before creating accounts, publishing, or anything that needs a card or money.

## Facts that save time
- Cloudflare's tools changed: configuration is `cloudflare.config.ts` and the command is `cf`. Wrangler files are not read.
- Each table is one Durable Object (`Table` in `server/worker.ts`). It sleeps when idle, so timers are alarms
  and all state is saved after each event. `Room` has no clock and no network of its own; both are passed in.
- It also runs on Vercel, where a table lives in Redis and several copies of the server work on it (`server/hub.ts`).
  A copy's memory of a table may be old: "nothing to do" only counts when said about a freshly loaded table. A job
  passed to `change` may run several times, so it must not touch anything outside the table it is given.
- The headers in `vercel.json` must equal `public/_headers` (a test compares them). `api/server.js` only
  points to the packed server, because the build runs first.
- Server and browser share the timings in `shared/pace.ts`. The turn clock starts after the animations.
- `src/scene.ts` plays events one after another, then settles on the server's picture. If anything looks wrong
  on screen for a moment, the next message corrects it.
- `src/ui/layout.ts` places seats, bets and cards by searching for free spots. `test/layout.test.ts` checks
  11 screen sizes with 2 to 9 seats. If you change bar or button heights in `table.css`, change them there too.
- `/cdn-cgi/` on a local server shows stored data, cards included. `vite.config.ts` blocks it for other devices.
  Do not remove that guard. The published site does not have it.
- Computer players: `server/bot.ts` has three levels. `test/arena.ts` compares them with the same decks dealt to both
  sides, so luck cancels out. Judge any change to a level with it, not with a few hands; plain results are mostly noise.
- When only one person sits at a table there is no turn clock (`Room.alone`) and `skip` finishes a hand they folded.
  A solo table starts when the browser says so, after the 3D room has loaded.
- Browser scripts use the installed Chrome through playwright-core.
- He rejected the first, flat table ("looks like every other poker site"). The look to match is
  `art3d/concept/concept-wide.png`: a real card room, a human dealer, real people.
- The 3D room only listens. `CardRoom.update(scene)` compares the new picture with the last one and works
  out what people do. It must never need anything the server does not already send to that player.
- A card nobody may see is made with `deck.make(null)`; its face has the back printed on both sides.
- `art3d/critic/critique.md` holds measured numbers for the target look: cloth about 2% brightness, faces about 14%,
  back wall under 1%. Judge light by those, not by eye. `art3d/critic/brief.md` can be run again with new screenshots.
- The page's canvas has no depth buffer. Everything 3D must be drawn through `Lens.draw`, never with `gl.render`.
- The room picture stores the square root of the light (1.0 = four times white), so load it as data, not as colour.
- Stop the dev server before `npm run test:browsers`: both use the same local database, and a locked one makes the
  rehearsal fail with "waited too long".
- `node e2e/lost.mjs` takes the 3D picture away in the middle of a hand and checks that it comes back.
- `node e2e/speed.mjs` switches parts of the picture off one by one and counts pictures per second.
- `window.room` exists in development. `node e2e/room.mjs laptop 5 6`, `node e2e/win.mjs phone 4 6` and
  `node e2e/strip.mjs laptop deal` photograph a real game; pictures land in `e2e/out`.
- Codex needs `--sandbox workspace-write` to save files: `codex exec --sandbox workspace-write - < brief.md`.
- `art3d/assets.local` (1.8 GB of downloads and exports) is not in git. Keep it.

## Status
- [x] Rules engine, live tables, computer players, website, art, sound
- [x] Unit tests, five-browser rehearsal, screen checks at 12 sizes
- [x] 3D card room: dealer, 13 characters, dealing, betting, showing, paying; home page to match
- [x] Playing against computers from the home page: 1 to 8 opponents, three levels, no clock, skip after folding
- [x] `npm run play` for this computer and the home Wi-Fi
- [x] GitHub: `Rugved3012/poker-online`, pushed to `main`. Vercel publishes `main` at https://poker-online-xi.vercel.app
- [ ] Cloudflare is not used, but still works: `npx cf auth login` once, then `npm run deploy`
- [ ] Try it on real phones, iPhone Safari above all. Only Chrome with phone-sized windows has been tested.

## Ideas, not promised
Tournaments with rising blinds, run it twice, hand replay, table voice chat.
