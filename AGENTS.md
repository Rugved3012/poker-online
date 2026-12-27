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
- Server and browser share the timings in `shared/pace.ts`. The turn clock starts after the animations.
- `src/scene.ts` plays events one after another, then settles on the server's picture. If anything looks wrong
  on screen for a moment, the next message corrects it.
- `src/ui/layout.ts` places seats, bets and cards by searching for free spots. `test/layout.test.ts` checks
  11 screen sizes with 2 to 9 seats. If you change bar or button heights in `table.css`, change them there too.
- `/cdn-cgi/` on a local server shows stored data, cards included. `vite.config.ts` blocks it for other devices.
  Do not remove that guard. The published site does not have it.
- Browser scripts use the installed Chrome through playwright-core.

## Status
- [x] Rules engine, live tables, computer players, website, art, sound
- [x] Unit tests, five-browser rehearsal, screen checks at 12 sizes
- [x] `npm run play` for this computer and the home Wi-Fi
- [ ] Publish (needs his yes and a free Cloudflare account): `npx cf auth login` once, then `npm run deploy`. A dry run passes: `npx cf deploy --prebuilt --dry-run`
- [ ] GitHub repository (needs his yes)
- [ ] Try it on real phones, iPhone Safari above all. Only Chrome with phone-sized windows has been tested.

## Ideas, not promised
Tournaments with rising blinds, run it twice, hand replay, table voice chat.
