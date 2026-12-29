# Plan: the board's edge (menu, footer and a checkered home page)

Status: approved by the owner, with one change: every chess board keeps solid squares, not the stripes in the mockup.

Asked for by the owner: use tricks from their Frontend Sugar library where they make sense, a menu that follows you and drops in from the top with a nice animation, more of the checkered look, the same colours, and chess pieces falling somewhere like the footer.

## Goal
Make the site feel more like a chess set without slowing down the one action: play a move and be told the opening. The first screen doesn't change.

## What changes

### 1. The menu drops in (from "Sticky header shrink")
- At the top of a page it looks as it does now. It scrolls away with the page, then a slimmer version (56px, was 64px) slides down from the top and stays with you in both directions.
- Its lower edge is two rows of small red and white squares, which fill in from left to right as it lands. The whole thing takes under 400ms.
- Back at the top, it returns to its place without a jump. The space it takes in the page is always kept.
- Boards and filters that stick below the menu use its new height.

### 2. The red line slides between menu links (from "Underline sweep")
- It moves to the link you point at or tab to, then goes back to the page you're on. Mouse and keyboard only.

### 3. Pieces fall into the footer (from "Drop ball" and the footer set)
- The footer opens with a strip of chessboard. When it comes into view, white and red pieces drop in one after another, each onto its own square. The king lands last and tips over: the page has ended, so has the game.
- 13 pieces on a computer, 5 on a phone so the king has room to fall. All done in under 1.5 seconds, once per page view.
- They speed up as they fall and stop dead, like a weighted piece. No bounce.
- Decoration only: hidden from screen readers, and never on top of a link.

### 4. "Three openings" becomes a chessboard
- Six large squares, alternating a board and its words. It replaces three rows that leave the right half of the page empty. On phones each board sits above its words.
- Same copy, same links. The boards have solid red squares, like the one you play on.

### 5. Small things you feel more than see
- **Accordion glide:** groups of named lines on an opening page slide open instead of jumping.
- **No white flash:** moving between pages keeps the menu still while the page behind it changes.
- **Prefetch on hover:** a page starts loading when you point at its link.

## Left out on purpose
| Trick | Why not |
|---|---|
| Cursor trails, magnetic buttons, tilting cards | They fight with dragging pieces on a board |
| Confetti, sparkles, hearts | Off tone: "plain, encouraging, exact" |
| Scroll reveals on every section | A listed sign of an AI-made site, in both DESIGN.md and Frontend Sugar |
| Liquid glass, flowing light | Gradients and glow in a two-ink design |
| Footer hidden under the page | On short phones the links could end up out of reach |
| Falling pieces anywhere else | One moment is a surprise. Three is a screensaver. |

## Changes to DESIGN.md (made first, if approved)
- **Motion:** two named exceptions to "a chess piece or a line being ruled": the menu dropping in, and groups sliding open. Falling pieces are pieces, but the footer gets a line of its own: once, under 1.5s, no bounce.
- **Motif:** boards are solid everywhere. The hatch now only means "out of book", "missed" and "watch out"; the checks mean "the edge of the board", used only on the menu and the footer.
- **Tokens:** `--header-slim: 56px`, one easing for falling, and the size of a check.
- **Pieces:** white and red on the dark footer, since black ones would disappear.
- **Chosen on purpose:** the hard-edged CSS gradient that draws the checks has no colour blending.

## Files touched
- `docs/DESIGN.md`, `src/styles/tokens.css`
- `src/layouts/Base.astro`, `src/styles/base.css`, new `src/scripts/header.ts`, `src/scripts/reveal.ts`
- New `src/components/Fallen.astro`
- `src/pages/index.astro`, `src/styles/home.css`
- `src/styles/{library,opening}.css`, `astro.config.mjs`
- `tests/site.e2e.mjs`

## Risks
- The menu sits above sticky boards on phones, where space is tight. Check 375 by 667 on the home, library and opening pages.
- Without JavaScript or with reduced motion, the menu stays put at the top as it does today, and the pieces are already standing.
- Older browsers skip the page transition and the sliding groups. Nothing breaks.

## Done when
- [ ] Screenshots at 375 / 768 / 1440 reviewed, plus frames of the menu and footer mid-motion
- [ ] Browser tests cover: the menu dropping in and returning, keyboard focus in it, the footer playing once, reduced motion, no JavaScript
- [ ] Existing site, account, API and book tests pass
- [ ] `scripts/slop-scan.sh` clean
- [ ] Defaults and bans checked by eye
- [ ] `anti-slop-audit` and `/code-review` run by a fresh reviewer, findings fixed
