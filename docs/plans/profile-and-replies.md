# Plan: a page of your own, Try replies and the story of each opening

The owner asked for all of this and said to build without waiting for approval.

## Goal
Make an opening easier to understand (what to choose, where it comes from, what to do when the other side doesn't follow it), and give people a page worth coming back to.

## Approach
- **Menu:** more room between the links.
- **Home page:** no squares around the board, and the red page ends on whole squares.
- **Opening pages:** the choices in the order you make them, each with a name. A third choice, Try replies: you move the other side, the name follows and the board answers with the book's most common reply. Black openings work the other way round.
- **History:** two short passages for each of the 103 openings, in `src/data/history.mjs`. The build stops if one is missing.
- **Me page:** six solid pieces on a small board. Pick which ones, their color and the page's color, and put them where you like. It's saved to the account, and other players see it only if you're listed in the community. Drawn with three.js, loaded only on Me and player pages. Browsers without WebGL get the flat pieces, and they move the same way.
- **From Frontend Sugar:** Filter reflow between Openings and Named lines, Tab pill glide on every pair of choices, and the form tricks: checked as you leave a box, typing mistakes offered a fix, pasted names tidied, steps counted.

## Files touched
- `src/scripts/replies.ts`, `opening.ts`, `library.ts`, `me.ts`, `player.ts`, `mine.ts`, `rover.ts`
- `src/lib/look.ts`, `solid.ts`, `display.ts`, `live.ts`, `signin.ts`
- `src/components/Display.astro`, `src/pages/openings/[slug].astro`, `me.astro`, `players/index.astro`, `privacy.astro`
- `worker/look.ts`, `index.ts`, `auth.ts`, `community.ts`, `migrations/0004_look.sql`

## Risks / open questions
- `migrations/0004_look.sql` must be applied to the accounts database before this goes live. The new server reads that column when anyone signs in.
- three.js is the largest script on the site, so it loads only where it's used.
- The history was checked against search results, not against the full text of the sources.

## Done when
- [x] Screenshots at 375 / 768 / 1440 reviewed, flaws fixed
- [x] `scripts/slop-scan.sh` clean
- [x] Defaults and bans checked by eye
- [x] Real copy in
