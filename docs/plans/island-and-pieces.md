# Plan: island menu, sign up, and pieces that move

The owner asked for all four on 29 December 2026, and to build without stopping for approval.

## Goal
Make the first ten seconds memorable, make joining obvious, and give people something to play with at the end of a page.

## Approach
1. **Island menu.** A bordered bar that floats clear of the edges, with the page's red running up behind it. It drops in when you arrive. Scroll, and it draws in to a small one using "Sticky header shrink" from Frontend Sugar. The current page sits on an ink square that moves with "Tab pill glide".
2. **Sign up.** A red "Sign up" button ("Join" on phones) with "Sign in" beside it. People who are signed in see "Me" instead. Nothing calls the server to find out: the cookie already says.
3. **First screen.** The pieces fall onto the board, file by file. A knight lands on the red page, always on the same square in its bottom corner, and stays there. (It first hopped about with every move. The owner asked for a fixed place.)
4. **Footer.** The fallen pieces can be picked up, thrown and knocked over (matter-js, loaded only once the footer is on screen). A button stands them up again.

## Files touched
`Base.astro`, `Naming.astro`, `Fallen.astro`, `tokens.css`, `base.css`, `home.css`, `header.ts`, `naming.ts`, `me.ts`, `account.ts`, new `rover.ts` and `loose.ts`, tests, DESIGN.md, copy.md.

## Risks
- Phones: four links and a button in 304px at the narrowest.
- Dragging a piece mustn't stop anyone scrolling past the footer.
- Pages must still work with no motion, no JavaScript, and scripts that fail to load.

## Done when
- [x] Screenshots at 375 / 768 / 1440 reviewed, plus the motion mid-way
- [x] Browser tests cover the island, the button in both states, the fall, the knight and the loose pieces
- [x] Site, account, API and book tests pass, `scripts/slop-scan.sh` clean
- [x] Defaults and bans checked by eye
- [x] Checked by a fresh reviewer, findings fixed
