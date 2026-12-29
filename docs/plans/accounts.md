# Plan: accounts, your openings and the community

Status: stage 1 is live, with accounts just for this website (email and password, or Google). On 29 December 2026 the owner asked for the rest to be built and published without further approvals.

## Goal
A player signs in, keeps the openings they've saved, says which ones they're playing now, and finds other players by name or by opening. Everything that works today keeps working without an account.

## What Chess.com offers (checked 28 December 2026)
- **A public data API, yes.** Read-only and no key needed. Tried live: a profile returns username, avatar, country and the free-text **Location** field; the monthly game list names the opening of each game.
- **Sign-in, not in that API.** Chess.com's own pages about sign-in access refuse automated visits, so whether and how it can be applied for is unconfirmed. The owner would need to ask Chess.com.
- **What works today:** link a Chess.com account by proving it's yours. We show a short code, the player puts it in Location on Chess.com, and we read the public profile to confirm. Then the code can be removed. Changes can take a while to reach the public data (one profile we checked was 27 minutes old), so the page keeps checking and says so.

## Sign-in
An account belongs to this website. No chess account is involved.

| Way in | For the player | Setup by the owner |
|---|---|---|
| **Email and password** | Create account, sign in, change password, change email | None, apart from reset emails (below) |
| **Continue with Google** | One tap, no new password | A Google sign-in client. The button stays hidden until its keys are set. |

Lichess sign-in is removed: button, server code, tests and wording. The live database has no accounts, so nobody loses one.

**On the page.** One form on `/me/` and in the pop-up that appears when a signed-out player presses Save. It switches between "Sign in" and "Create account" and asks only for email and password. Passwords are 10 characters or more, any characters, with a show button and support for password managers. The username stays optional and is set afterwards.

**Keeping passwords safe**
- The browser runs the password through a deliberately slow scramble (PBKDF2, 600,000 rounds) before sending it, so the server never sees the password itself. The server scrambles the result again with a random salt and stores only that. This also fits the free Cloudflare plan, which allows 10 ms of computing per request.
- A wrong email and a wrong password get the same answer. Attempts are limited per address and per email.
- Changing or resetting a password signs out every other device.
- Google and password accounts with the same email are never joined automatically. A signed-in player can add the other way in from `/me/`.

**Forgotten passwords.** A link that works once, for an hour, sent by email. Cloudflare Email Service sends it. That needs the Workers Paid plan and one of the owner's domains set up for sending. Until a sender address is set, the link is hidden and the form says passwords can't be reset yet.

The first time a reset link is used, the email is proved to belong to that person, so any Google sign-in added before then is removed.

**Privacy.** We now keep an email address for password accounts, used only for signing in and resets, never shown to other players. The privacy page, `docs/copy.md` and the sign-in wording change to say so.

## Pages
| Path | What it does |
|---|---|
| `/me/` | **Playing now:** a primary and a secondary opening for each job: as White, against 1.e4, against 1.d4. **Saved:** everything bookmarked. **Practice:** today's Learn list, on every device. |
| `/community/` | One box searches usernames, Chess.com names and openings; a second filter picks a Chess.com rating range. Shows people who chose to be listed, and marks the openings you share. (A filter by side was dropped: naming the opening already says which side.) |
| `/players/<name>/` | One player's playing-now openings, saved openings and, if linked, Chess.com name and rating. |
| Every opening page | **Save** and **I play this** (primary or secondary), and how many listed players play it. |

Once Chess.com is linked, `/me/` can also show what the player's recent games really opened with, beside what they say they play.

## Privacy and safety
- New profiles are **private**. Being listed in the community is a switch the player turns on.
- Public profiles show a chosen username, openings and, if the player links one, a chess account. Never an email address or real name.
- No messages or comments in this version, so there's nothing to moderate except usernames: reserved names, a block list and a report button. A name reported from five networks within 30 days, by accounts more than a day old, is hidden until its owner picks another. The README says how the owner can look at reports, hide a name or give one back.
- Being listed is for players aged 13 and over. That age is our default; the owner can change it.
- Players' pages ask search engines not to list them.
- Download my data and Delete my account are on `/me/` from day one.
- A short privacy page is needed before launch; the owner should review it and supply a contact address.

## How it's built
- The site stays static. One Cloudflare Worker adds `/api/*`, backed by a D1 database called `still-in-book`.
- Tables: `chess` (linked account and rating), `reports`, `barred` (hidden usernames), `users`, `identities` (Google id), `passwords` (email, salt, scrambled password), `resets` (hashed, one hour), `sessions` (hashed), `playing` (user, job, rank, opening), `saved`, `practice`.
- Recent Chess.com games are handed on by our server unread and unkept, and worked through in the player's own browser: a month of games can be several megabytes, too much for the free plan's computing time. (Asking Chess.com straight from the browser was tried first, but it can answer with a robot check there.)
- Sessions use a secure, HTTP-only cookie. Every write checks the session and the request's origin, and is rate limited.
- Signing in for the first time offers to bring over the practice lines already in the browser.

## Order of work
1. Sign-in, saved openings, playing now, `/me/`.
2. Community search, public profiles, report button.
3. Chess.com linking and "what you've been playing" from recent games.

Each stage is tested and reviewed before it's published.

## Risks / open questions
- **Database slot:** the Cloudflare account has 9 databases. The free plan allows 10, so on that plan this takes the last one.
- **Deploying:** file uploads to Cloudflare fail from the cloud session, so stage 1 is either packed as it is now or deployed from the owner's computer.
- **The brief says no accounts.** On approval, `docs/brief.md`, `docs/copy.md` and the "No account needed" lines change to "No account needed to learn".
- **Moving to a custom domain** means updating the Google sign-in client.

## Done when
- [ ] Screenshots at 375 / 768 / 1440 reviewed, flaws fixed
- [ ] `scripts/slop-scan.sh` clean, bans checked by eye
- [ ] One player can't read or change another's private data (tested)
- [ ] Export and delete tested
- [ ] Real copy in, privacy page approved
