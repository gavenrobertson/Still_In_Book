# Plan: the Me page's forms

The owner asked for nice animations on every form in the Me page: not too snappy, with proper loading states, and buttons that load while they save. From Frontend Sugar where it fits.

## Goal
Every press answers at once, shows that it's working, and says clearly when it's done.

## Approach
- **Button to progress, Pulse to confirm, Checkmark draw:** a pressed button fills from the left while a small square laps a four-square board beside "Saving". When the account confirms, the fill finishes in ink and a tick draws itself. Then the pop-up closes or the page moves on. The loading state shows for at least half a second, so it never flickers.
- **Modal pop:** pop-ups slide open from the top edge and close the same way, while the page dims.
- **Accordion glide:** forms change height smoothly when a message appears or you switch between signing in and creating an account.
- **Inline validation:** a problem rules a red line under its box, left to right.
- **Toggle, checkbox, radio group:** the community tick box draws its tick.
- **Skeleton handoff:** while the account loads, the page holds the shape of "Playing now", and the real thing wipes across it. Only when loading takes more than a moment.
- With reduced motion, the words change and nothing moves or waits.

## Covers
Sign in, create account, forgot and reset password, email and password, Google, username, community tick box, Chess.com, choosing an opening, bringing lines over, sign out, delete account, reporting a username.

## Files touched
- New: `src/lib/press.ts`, `src/lib/breathe.ts`
- `src/lib/signin.ts`, `src/lib/account.ts`, `src/lib/offer.ts`, `src/scripts/me.ts`, `src/scripts/player.ts`, `src/pages/me.astro`, `src/styles/account.css`
- `docs/DESIGN.md`, `docs/copy.md`, `tests/account.e2e.mjs`

## Done when
- [x] Screenshots at 375 / 768 / 1440 reviewed, flaws fixed
- [x] `scripts/slop-scan.sh` clean
- [x] Defaults and bans checked by eye
- [x] Real copy in
