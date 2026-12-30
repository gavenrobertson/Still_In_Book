# Plan: light and dark mode, switched by a pawn

## Goal
People who read openings at night can turn the page dark. The owner asked for a pawn as the switch, and for every color to be properly contrasted. The board, the primary action, looks and works the same in both.

## Approach
- **The switch:** two board squares in the menu bar, one white and one black, with a pawn on one of them. A white pawn on the white square is light mode. Press it, and the pawn hops to the black square and lands black. It's in the bar on every page at every width, so phones don't have to open the menu. It's a real `role="switch"` called "Dark mode".
- **First visit** follows the device's own setting, and keeps following it until the switch is pressed. The choice is remembered in this browser, and other open tabs follow it.
- **No flash:** the class goes on `<html>` in the head script, before anything is drawn.
- **Two sets of tokens, not a second set of styles.** The page's inks swap: the paper goes warm black and the words go warm white. Things that are *printed* keep their own inks in both modes: red pages, boards, pictures, the footer and the profile's chosen color. In the dark those inks are a little dimmer, so a white board doesn't glare.
- **Pieces never swap.** White is white and black is black. A black piece standing on the dark page gets a pale outline.
- **Motion:** the new mode spreads out from the pawn, the same wipe as the Me page's color (600ms). With reduced motion it swaps at once.

## Files touched
- `docs/DESIGN.md`, `docs/copy.md`, `src/styles/tokens.css` first
- `src/layouts/Base.astro`, `src/components/Mode.astro` (new), `src/lib/wipe.ts` (new, out of `me.ts`), `src/scripts/mode.ts` (new)
- the style sheets, where a rule used a page ink for something printed
- `src/lib/solid.ts` (reads its inks from the board it draws, not the page)
- `public/brand/`: the logo with white words, from `scripts/build-logo.mjs`
- `tests/contrast.mjs` (new): measures words and keyboard rings on a drawn page. `tests/site.e2e.mjs`: the switch, and that measure on real pages in both modes

## Risks
- `--ink` and `--paper` were used for the page and for print. Each use has to land on the right side.
- Pages made ready early must open in the current mode.
- The menu bar has little room at 320px and 720px.

## Done when
- [x] Every page in dark at 375 / 768 / 1440 looked at, flaws fixed, and light unchanged
- [x] Every word measured on the drawn page: 4.5:1, or 3:1 when large, in both modes
- [x] `scripts/slop-scan.sh` clean
- [x] Defaults and bans checked by eye
- [x] Reviewed in a fresh session
