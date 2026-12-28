# Plan: the whole site (v1)

Approved by the owner's kickoff answers: audience "beginners and improving players", direction "two-colour chess book", first action "play moves on a live board", checkpoints "build it straight through".

## Goal
A visitor plays a move, sees the opening named, finds one they like, and learns it.

## Pages
| Path | What it does |
|---|---|
| `/` | Naming board, how names grow (scroll), starter picks, ways into the library, how learning works |
| `/openings/` | Library. Filters: search, side, first move, type, style, level, how common, ECO volume. Switch between openings and every named line. |
| `/openings/<slug>/` | Board with Watch and Learn. Ideas for both sides, what to watch for, what it can turn into, every named line. |
| `/explore/` | Full-size naming board with the list of book moves from any position. |
| `/learn/` | Starter picks, saved lines, what's due for practice. |
| `/404` | "This page is out of book." |

## Approach
- `scripts/build-book.mjs` reads `data/eco/*.tsv`, replays every line with chess.js, and writes a position graph. Positions are matched by layout, so move orders that transpose are found by the data rather than typed by hand.
- Editorial text lives in `src/data/families.mjs` and `src/data/notes.mjs`. The build fails if a line is illegal or a family has no write-up.
- One `Board` class serves every page: drag, tap-tap and keyboard.
- Pages are static HTML and readable without JS. JS adds the board and filters.

## Risks / open questions
- 400 Sicilian lines on one page: group by variation, collapsed.
- Editorial ratings are judgement calls; the owner may want to adjust them.

## Done when
- [ ] Screenshots at 375 / 768 / 1440 reviewed, flaws fixed
- [ ] `scripts/slop-scan.sh` clean
- [ ] Defaults and bans checked by eye
- [ ] Real copy in
- [ ] Data tests pass
