# Brief: Still in Book

## Who it's for
- **Primary visitor:** a beginner or improving player (roughly 400 to 1500 online) who knows how the pieces move, keeps getting lost by move 5, and wants an opening they can remember. Often on a phone, between games.
- **Secondary visitors:** a player who just lost to something and wants to know what it was; a returning learner coming back to practise saved lines.

## The one action
> Play a move on a live board and be told what opening you're in.

The board is in the first screen on a phone. No account needed, no setup.

## Supporting actions (in priority order)
1. Filter the full library of openings and defenses to find one that suits you.
2. Watch an opening play itself, move by move.
3. Learn it: follow the moves with help, then play them from memory.
4. See what an opening can turn into, and what the opponent can do about it.
5. With a free account: say what you play, save openings and lines, and keep practice on every device.
6. Find other players by name or opening, and compare what you say you play with your recent Chess.com games.
7. Leave a tip, for anyone who enjoys the site. It never gets in the way of 1 to 6.

## Tone
Three words: plain, encouraging, exact.
Not this: grandmaster-gatekeeping, hype, "crush your opponents".

## The one idea
> "Book" is the part of the game that's already written. Learn enough of it to know where yours begins.

## Reference
- The Still in Book logo: a pawn cut out of a red open book. Take its flat red, warm black, white cut-outs and heavy rounded letters.
- 1970s two-colour opening manuals: one ink, one red, diagrams with hatched dark squares.

## Constraints
- **Content the client will maintain:** opening write-ups in `src/data/families.mjs`, move notes in `src/data/notes.mjs`. Line names and moves come from `data/eco/*.tsv`.
- **Existing brand assets:** logo set (SVG), red `#bf2f1f`, ink `#231512`.
- **Tech / hosting:** static pages (Astro) on Cloudflare, with a small account server (`worker/`) and database behind `/api/`. Everything except accounts works without it. Signed-out progress is saved in the visitor's browser.
- **Budget / timeline:** built in one pass; the owner reviews the finished site.
- **Must keep:** the original logo files, unchanged. The site shows the book version the owner asked for: paper pages, page edges, a red cover and a black pawn.

## Trust signals we can actually use
Counts computed from the data at build time (named lines, openings, positions). The dataset is credited. No win rates, user numbers or testimonials: we don't have them.

## Signature feature
The naming board. Play any moves and the page renames itself in giant type as the opening gets more specific, until you leave book. Then it says which move did it.
