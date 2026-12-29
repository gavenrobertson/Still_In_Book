# Plan: the "Make it yours" menu, and room around the marked link

The owner asked for Frontend Sugar on this menu, and for space above and below the highlighted link.

## Goal
Make setting up your page feel like setting up a board, and show each choice before you read it.

## Approach
- **Accordion glide:** the menu slides open and its plus folds into a minus.
- **Tab pill glide:** piece colors and page colors are one row each. The filled square glides to your choice, and each choice has a dab of its color.
- **Checkmark draw:** a square for each piece. Pick one and it lands there in its ink, with a drawn tick.
- **Dark-mode wipe:** a new page color spreads from the choice you pressed. Where a browser can't, or motion is reduced, it just changes.
- **Explain disabled buttons:** the last piece can't be removed, and the menu says why instead of ignoring the press.
- **The site's menu:** the ink square and the red button stand 8px clear of the bar's top and its checkered edge. The whole height still takes a press.

## Files touched
- `src/pages/me.astro`, `src/scripts/me.ts`, `src/lib/display.ts`, `src/lib/solid.ts`
- `src/styles/account.css`, `src/styles/base.css`

## Done when
- [x] Screenshots at 375 / 768 / 1440 reviewed, flaws fixed
- [x] `scripts/slop-scan.sh` clean
- [x] Defaults and bans checked by eye
- [x] Real copy in
