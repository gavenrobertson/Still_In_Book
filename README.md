# Still in Book

A chess openings site: play moves on a board and see what the opening is called, filter every opening and defense, watch any line play itself, then learn it from memory.

103 openings and defenses, 3,865 named lines. The pages are static files. An optional account, with an email and password or Google, keeps what you play, what you've saved and your practice on every device. Players can choose to be found in the community and can link a Chess.com account. Without one, practice stays in the visitor's browser.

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
The site runs on Cloudflare at https://still-in-book.gaven-robertson.workers.dev. Cloudflare builds and publishes every push to `main`. A push doesn't change the accounts database, so if there are new `migrations/`, or to publish by hand, run this (`npx wrangler login` once first):
```bash
npm run deploy
```
Accounts use a Cloudflare D1 database called `still-in-book`, which already exists; `npm run deploy` applies any new `migrations/` to it.

Google sign-in needs an OAuth client of type "Web application" in Google Cloud, with `https://still-in-book.gaven-robertson.workers.dev/api/auth/google/callback` as its redirect address. Store its two values with `npx wrangler secret put GOOGLE_CLIENT_ID` and `npx wrangler secret put GOOGLE_CLIENT_SECRET`. The button stays hidden until both are set.

Notes of networks and addresses, used to limit abuse, are mixed with a secret called `NOTE_KEY`. Any long random text will do: `openssl rand -hex 32 | npx wrangler secret put NOTE_KEY`.

Password reset emails go through Cloudflare Email Service. Set up a domain there (Compute, then Email Service, then Onboard Domain) and have the Workers Paid plan, which is needed to email anyone who isn't a verified address of yours. Then add the sender to `wrangler.jsonc` as `"vars": { "RESET_FROM": "hello@your-domain" }` and deploy. Until then "Forgot your password?" stays hidden and the form says resets aren't available.

## Look after the community
Players appear only if they choose to. A username is hidden by itself once accounts on five different networks, each more than a day old, within 30 days have reported it; its owner can pick another. To see recent reports:
```bash
npx wrangler d1 execute still-in-book --remote --command "SELECT name, reason, count(*) AS reports, datetime(max(created), 'unixepoch') AS latest FROM reports GROUP BY name, reason ORDER BY max(created) DESC LIMIT 50"
```
To hide a username yourself:
```bash
npx wrangler d1 execute still-in-book --remote --command "INSERT INTO barred (name, created) VALUES ('the-name', unixepoch())"
```
To give one back, clear its reports too:
```bash
npx wrangler d1 execute still-in-book --remote --command "DELETE FROM barred WHERE name = 'the-name'; DELETE FROM reports WHERE name = 'the-name'"
```
Words that can't be used in usernames are in `worker/names.ts`.

## More about hosting
Settings are in `wrangler.jsonc`. If you add your own domain, change the address in `astro.config.mjs` so search engines get the right links. `dist/` also works on any other static host, without accounts.

## Change the content
| To change | Edit |
|---|---|
| An opening's description, plans, tip, difficulty, style or main line | `src/data/families.mjs` |
| An opening's history and the idea behind it | `src/data/history.mjs` |
| The reason shown under a single move | `src/data/notes.mjs` |
| The three suggested openings | `src/data/starters.ts` |
| Colors, type, spacing | `docs/DESIGN.md` first, then `src/styles/tokens.css` |

Run `npm run book` afterwards. It stops with a message if a move is illegal or something is missing.

Difficulty, style and "how often you'll meet it" are judgement calls, not statistics. The site says so.

## Where things are
- `data/results.tsv`: who won in real games, by opening name, from the [Lichess open database](https://database.lichess.org) (CC0). `scripts/count-results.mjs` makes it
- `data/eco/`: the source list of named lines, from [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0)
- `scripts/build-book.mjs`: turns that list into a map of positions, which is how it knows when one opening turns into another
- `src/lib/board.ts`: the board (drag, tap, keyboard)
- `src/scripts/`: one file per page: `naming`, `library`, `opening`, `learn`, `home`
- `public/brand/`: the logo files. `book-*.svg` are the ones the site uses, made by `node scripts/build-logo.mjs`; `still-in-book-*.svg` are the originals
- `worker/`: the account server. `migrations/` holds its database tables
- `docs/`: brief, design system, copy rules, plan. The template this repo started from is described in `docs/starter-template.md`.

## Tip jar
The page at `/tip/` and the line in the footer go to the payment page in `LINK` in `src/lib/tip.ts`, and disappear if it's empty. It can be any of these (PayPal.Me, Ko-fi, or a Stripe payment link where customers choose what to pay). To see it without publishing it: `TIP_LINK=https://paypal.me/example npm run build`, then `npm run preview`.
