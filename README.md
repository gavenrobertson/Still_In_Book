# Still in Book

A chess openings site: play moves on a board and see what the opening is called, filter every opening and defense, watch any line play itself, then learn it from memory.

103 openings and defenses, 3,865 named lines. The pages are static files. An optional account, with Google or Lichess sign-in, keeps what you play, what you've saved and your practice on every device; without one, practice stays in the visitor's browser.

## Run it
```bash
npm install
npm run dev
```
Then open http://localhost:4321.

| Command | What it does |
|---|---|
| `npm run dev` | Pages only, with live reload. Accounts show as unavailable |
| `npm run dev:site` | The built site with its account server and a local database, on port 8787. Run `build` first |
| `npm run build` | Rebuilds the opening data, then the site, into `dist/` |
| `npm run preview` | Serves `dist/` |
| `npm run book` | Rebuilds only the opening data |
| `npm test` | Checks the data: every line is legal, every link works, every opening has a write-up |
| `npm run test:site` | Plays through the built site in a browser. Run `build` and `preview` first. |
| `npm run test:api` | Tests the account server against a throwaway database. Run `build` first. |
| `npm run test:account` | Tests signing in, saving and the Me page in a browser. Run `build` first. |
| `npm run check` | Type check |
| `npm run slop` | Scans for the design tells listed in `docs/LOOK.md` |

## Put it online
The site runs on Cloudflare at https://still-in-book.gaven-robertson.workers.dev. To publish the current code (run `npx wrangler login` once first):
```bash
npm run deploy
```
Accounts need two things set up once, before the first deploy that includes them:
1. A database. Run `npx wrangler d1 create still-in-book` and put the id it prints in `wrangler.jsonc`. `npm run deploy` creates the tables.
2. For Google sign-in, an OAuth client of type "Web application" in Google Cloud, with `https://still-in-book.gaven-robertson.workers.dev/api/auth/google/callback` as its redirect address. Store its two values with `npx wrangler secret put GOOGLE_CLIENT_ID` and `npx wrangler secret put GOOGLE_CLIENT_SECRET`. Until both are set, only Lichess is offered. Lichess needs no setup.

Settings are in `wrangler.jsonc`. If you add your own domain, change the address in `astro.config.mjs` so search engines get the right links. `dist/` also works on any other static host, without accounts.

## Change the content
| To change | Edit |
|---|---|
| An opening's description, plans, tip, difficulty, style or main line | `src/data/families.mjs` |
| The reason shown under a single move | `src/data/notes.mjs` |
| The three suggested openings | `src/data/starters.ts` |
| Colors, type, spacing | `docs/DESIGN.md` first, then `src/styles/tokens.css` |

Run `npm run book` afterwards. It stops with a message if a move is illegal or something is missing.

Difficulty, style and "how often you'll meet it" are judgement calls, not statistics. The site says so.

## Where things are
- `data/eco/`: the source list of named lines, from [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0)
- `scripts/build-book.mjs`: turns that list into a map of positions, which is how it knows when one opening turns into another
- `src/lib/board.ts`: the board (drag, tap, keyboard)
- `src/scripts/`: one file per page: `naming`, `library`, `opening`, `learn`, `home`
- `public/brand/`: the logo files. `book-*.svg` are the ones the site uses, made by `node scripts/build-logo.mjs`; `still-in-book-*.svg` are the originals
- `worker/`: the account server. `migrations/` holds its database tables
- `docs/`: brief, design system, copy rules, plan. The template this repo started from is described in `docs/starter-template.md`.
