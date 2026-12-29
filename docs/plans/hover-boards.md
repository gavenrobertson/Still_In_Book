# Plan: boards on hover

Asked for by the owner: "when you hover for a time on lines or where it connects sections a pop-up hover shows the actual moves, big enough to see exactly what's going on but not too big", and boards already on the page should play their moves on hover.

## Goal
See what a line is before choosing it.

## Approach
- **Pop-up board:** resting on a named line, a reply, a connection or a saved line for a moment opens one 320px board with its moves written beside it. The moves play once and stop on the final position. It sits beside the list, not over it. Keyboard focus opens it, Escape closes it, and the pointer can move into it.
- **Boards already on the page:** the same diagram plays its real moves in place, one at a time, then settles back when the pointer leaves.
- **Touch:** there is no hover, so each line gets a small board button that opens the same view as a sheet.
- **Reduced motion:** the pop-up shows the final position and the moves without playing; small boards stay still.
- The board and chess rules load the first time they're needed.

## Files
`src/scripts/peek.ts`, `src/lib/{peek-view,replay,diagram}.ts`, `src/components/{Diagram,Rows}.astro`, `src/styles/peek.css`, and the links in the opening, library and practice pages.

## Done when
- [x] Screenshots at 375 / 768 / 1440 reviewed, flaws fixed
- [x] `scripts/slop-scan.sh` clean
- [x] Defaults and bans checked by eye
- [x] Browser tests cover hover, leaving, keyboard, touch and reduced motion
