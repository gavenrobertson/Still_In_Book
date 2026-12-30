# Plan: a phone menu, faster solid pieces, a glide to the story

## Goal
Three things the owner asked for. Phones get a menu button and links that are easy to hit. The board of pieces on Me is there soon after the click. "The story behind it" takes you down the page instead of jumping.

## Approach
- **Menu, under 720px:** the bar holds the whole logo and one button. The links open in a second island below it: ruled rows, the current page on ink, "Sign up" in red. It's the browser's own popover, so Escape and a tap outside close it and it works without scripts.
- **Pieces:** tracing the flat outlines took over half a second on every visit. `scripts/build-outlines.mjs` traces them once into `src/data/outlines.json`. The script that draws them is fetched ahead for people who are signed in, once a visit, when a page has gone quiet or they point at Me. On Me it starts at once instead of after the page has loaded, and shapes the pieces while the account is on its way.
- **Story link:** the link still does the moving, so the address and Back work as before. The page glides only for that click, and not with reduced motion.

## Risks / open questions
- A changed piece in `Sprite.astro` needs its outlines traced again. A test says so.

## Done when
- [x] Screenshots at 375 / 768 / 1440 reviewed, flaws fixed
- [x] `scripts/slop-scan.sh` clean
- [x] Defaults and bans checked by eye
- [x] Real copy in
