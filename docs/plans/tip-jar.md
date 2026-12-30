# Plan: Tip jar

Status: waiting for the owner's approval and tip link.

## Goal
Give people who like the site a way to say thanks, without getting in the way of the board. Tips are appreciated and never expected. Nothing is locked behind one.

## Approach
- **Where:** the footer, so it's on every page. It isn't in the menu, on the first screen, in a pop-up or beside a board.
- **What it looks like:** a short line at the top of the footer's last column, above the Lichess credit. Same type, colors and underlined link as the rest of the footer. No button, no icon, no third-party badge.
- **Words (new, to be added to `docs/copy.md`):** "Still in Book is free. If it helped, there's a [tip jar]. Tips are greatly appreciated, never expected."
- **How it works:** a plain link to the owner's own tip page (Ko-fi or similar), in the same tab like the other links. No script, cookie or widget from the tip service, and no payment details on our site.
- **The link lives in one place:** `src/data/tips.ts`. If it's empty, the line doesn't show.
- **Privacy page:** one sentence saying the tip jar is on another site, which has its own privacy policy, and that we never see card details.
- **Motion:** none.

## Files touched
- `src/data/tips.ts` (new)
- `src/layouts/Base.astro`
- `src/styles/base.css`, only if the spacing needs it
- `src/pages/privacy.astro`
- `docs/copy.md`
- `tests/site.e2e.mjs`: the link is in the footer and goes to the right address

## Risks / open questions
- **Needed from the owner:** the tip page's address. It can't go live without one.
- Tip pages can show the owner's name to people who tip. Check how the page looks before sharing it.
- Pushing to `main` publishes the site, so that waits for the owner's go-ahead.

## Done when
- [ ] Screenshots at 375 / 768 / 1440 reviewed, flaws fixed
- [ ] `scripts/slop-scan.sh` clean
- [ ] Defaults and bans checked by eye
- [ ] Real copy in, and the link opens the owner's tip page
- [ ] Keyboard focus visible on the link, and it's at least 44 px tall to tap on phones or sits in a line of text
