# Plan: pictures on the best known openings

The owner asked for some flair on the popular openings, such as Big Ben on the London, tied to the real story behind each one.

## Goal
You remember where an opening comes from, because you've seen it.

## Approach
- One flat drawing in "The story behind it", in the empty column under the heading, in the site's own colors and with its own pieces.
- 17 openings: London, French, Scotch, Sicilian, Italian, Ruy Lopez, Vienna, Petrov, Caro-Kann, Scandinavian, Queen's Gambit, Semi-Slav, Indian, King's Indian, Catalan, Dutch and English.
- A caption ties each to the story. The French has the Arc de Triomphe, finished in the year its match by post ended, because the Eiffel Tower came 50 years later.
- It rises from its ground line once, like a pop-up book.

## Files touched
- New: `src/data/pictures.mjs`, `src/components/Picture.astro`
- `src/pages/openings/[slug].astro`, `src/styles/opening.css`, `src/scripts/reveal.ts`, `docs/DESIGN.md`, `docs/copy.md`, `tests/site.e2e.mjs`

## Done when
- [x] Screenshots at 375 / 768 / 1440 reviewed, flaws fixed
- [x] `scripts/slop-scan.sh` clean
- [x] Defaults and bans checked by eye
- [x] Real copy in
