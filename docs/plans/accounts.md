# Plan: accounts, your openings and the community

Status: **waiting for the owner's approval.** Nothing here is built yet.

## Goal
A player signs in, keeps the openings they've saved, says which ones they're playing now, and finds other players by name or by opening. Everything that works today keeps working without an account.

## What Chess.com offers (checked 28 December 2026)
- **A public data API, yes.** Read-only and no key needed. Tried live: a profile returns username, avatar, country and the free-text **Location** field; the monthly game list names the opening of each game.
- **Sign-in, not in that API.** Chess.com's own pages about sign-in access refuse automated visits, so whether and how it can be applied for is unconfirmed. The owner would need to ask Chess.com.
- **What works today:** link a Chess.com account by proving it's yours. We show a short code, the player puts it in Location on Chess.com, and we read the public profile to confirm. Then the code can be removed. Changes can take a while to reach the public data (one profile we checked was 27 minutes old), so the page keeps checking and says so.

## Sign-in
| Choice | For the player | Setup by the owner |
|---|---|---|
| **Google and Lichess (recommended)** | One tap, no new password | Create a Google sign-in client (about 10 minutes). Lichess needs none. |
| Chess.com code only | No other account, but a code to paste on each new device | None |
| Emailed link | Works for everyone | An email-sending service and a domain |

We never store passwords. If Chess.com grants real sign-in later, it becomes a third button on the same accounts.

## Pages
| Path | What it does |
|---|---|
| `/me/` | **Playing now:** a primary and a secondary opening for each job: as White, against 1.e4, against 1.d4. **Saved:** everything bookmarked. **Practice:** today's Learn list, on every device. |
| `/community/` | Search by username or by opening; filter by side and rating. Shows people who chose to be listed. |
| `/players/<name>/` | One player's playing-now openings, saved openings and, if linked, Chess.com name and rating. |
| Every opening page | **Save** and **I play this** (primary or secondary), and how many listed players play it. |

Once Chess.com is linked, `/me/` can also show what the player's recent games really opened with, beside what they say they play.

## Privacy and safety
- New profiles are **private**. Being listed in the community is a switch the player turns on.
- Public profiles show a chosen username, openings and a linked chess account. Never an email address or real name.
- No messages or comments in this version, so there's nothing to moderate except usernames: reserved names, a block list and a report button.
- Download my data and Delete my account are on `/me/` from day one.
- A short privacy page is needed before launch; the owner should review it and supply a contact address.

## How it's built
- The site stays static. One Cloudflare Worker adds `/api/*`, backed by a D1 database called `still-in-book`.
- Tables: `users`, `identities` (Google or Lichess id), `sessions` (hashed), `playing` (user, job, rank, opening), `saved`, `practice`, `reports`.
- Sessions use a secure, HTTP-only cookie. Every write checks the session and the request's origin, and is rate limited.
- Signing in for the first time offers to bring over the practice lines already in the browser.
- Lichess sign-in uses its public flow, which needs no app registration or secret. Only the account's id and name are read.

## Order of work
1. Sign-in, saved openings, playing now, `/me/`.
2. Community search, public profiles, report button.
3. Chess.com linking and "what you've been playing" from recent games.

Each stage is tested and shown to the owner before the next.

## Risks / open questions
- **Database slot:** the Cloudflare account has 9 databases. The free plan allows 10, so on that plan this takes the last one.
- **Deploying:** file uploads to Cloudflare fail from the cloud session, so stage 1 is either packed as it is now or deployed from the owner's computer.
- **The brief says no accounts.** On approval, `docs/brief.md`, `docs/copy.md` and the "No account needed" lines change to "No account needed to learn".
- **Children play chess.** Private by default and no messaging keep this simple, but the owner should decide on a minimum age.
- **Moving to a custom domain** means updating the Google sign-in client.

## Done when
- [ ] Screenshots at 375 / 768 / 1440 reviewed, flaws fixed
- [ ] `scripts/slop-scan.sh` clean, bans checked by eye
- [ ] One player can't read or change another's private data (tested)
- [ ] Export and delete tested
- [ ] Real copy in, privacy page approved
