# Plan: a drawing for every opening

## Goal
Openings are easier to tell apart and to remember when each has a face. The owner asked for "little cool flairs for every opening", such as a fried liver for the Fried Liver.

## Approach
- Every opening gets a drawing in the style the best known ones already have: the site's own pieces, red, light red, ink and paper.
- It shows twice: large with its caption in "The story behind it", and small beside the title, standing on the bar.
- 35 pictures belong to named lines (Fried Liver, Halloween, Fishing Pole, Swiss Cheese, Mad Dog and so on). Picking one swaps the small picture.
- Captions are true and agree with the history beside them. Where a name's origin is unknown, the caption says so.
- Motion: a new picture rises once in 420 ms, and pointing at it makes it hop once. Nothing moves with reduced motion.
- It's part of the page, so it needs no extra request and works before any script runs.

## Files touched
- `src/data/pictures.mjs`, `src/data/line-pictures.mjs`, `src/components/Flair.astro`, `src/scripts/flair.ts`
- `src/pages/openings/[slug].astro`, `src/styles/opening.css`, `docs/DESIGN.md`, `tests/site.e2e.mjs`

## Done when
- [ ] Every opening has one, with a caption, and none touches a word at any width
- [ ] Screenshots at 375 / 768 / 1440 reviewed, flaws fixed
- [ ] `scripts/slop-scan.sh` clean, bans checked by eye
- [ ] Reviewed by someone who didn't build it
