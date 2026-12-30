# Copy: Still in Book

## Voice
- **Sounds like:** the stronger player at your club who explains things without making you feel slow.
- **Doesn't sound like:** a course seller, or a database.
- Explain the idea before the theory. Say what the move does: "attacks e5", not "exerts pressure".
- Chess words are fine once explained. "Book", "transpose" and "gambit" get a plain definition on first use.
- Short sentences. Contractions are fine. Honest about bad openings.

## Banned phrases
elevate · seamless · unleash · supercharge · journey · empower · boost · transform your · cutting-edge · world-class · next-level · crush · dominate · destroy your opponents · secret weapon · any line a competitor could use unchanged

## Facts (source of truth)
| Item | Value | Source / confirmed by |
|---|---|---|
| Name | Still in Book | Logo |
| Win rates, on opening pages and the openings list | Counted by `scripts/count-results.mjs` into `data/results.tsv` | Lichess open database, CC0, rated blitz, rapid and classical, August to November 2026 |
| Named lines, openings, positions | Computed at build into `src/data/generated/stats.json` | lichess-org/chess-openings, CC0 |
| Accounts | Optional and free. Email and password, or Google. We keep the email and a scrambled password, or the account number Google gives us; a username if chosen, whether you're listed, what you play, what you saved, practice, and a linked Chess.com name and rating. | `worker/`, `/privacy/` |
| User counts | None. Never invent them, or any other number. | |
| Contact address | Not supplied | Owner to confirm |

Difficulty, style and how common an opening is are editorial judgements in `src/data/families.mjs`, and the site says so.

## Page copy
### Home
- **Headline:** How long can you stay in book?
- **Subhead:** Play any first move. We'll name the opening as you go, and tell you the moment you're on your own.
- **Under the board:** "The longest line in the book is 18 moves" (counted at build time), then "Move 5 of 18, still in book", then "You stayed in book for 4½ moves". Half a move is one side's turn. Back by another move order: "Move 2 of 18, back in book". Out a second time: "You left book again on move 4". At the end of a line: "You played this line to its end: 8 moves".
- **Primary action:** the board. **Buttons:** Play it for me / Take back / Start over
- **Sections:** The name gets longer as you go · Three openings cover most of your games · Find one that suits you · Watch it, follow it, then do it from memory

### Library
- **Headline:** Every opening and defense

## Microcopy
- Left book: "That's out of book. Your game starts here."
- Pop-up board on touch: "See the moves" opens it; "Open this line", "Play again" and "Close" inside.
- When the book doesn't load: "The opening names didn't load. We'll keep trying. The board still works."
- The pawn in the menu that switches light and dark is called "Dark mode", and is on or off.
- Menu: "Sign up" and "Sign in" for visitors ("Join" on phones), "Me" once signed in.
- Footer, under the pieces: "The pieces are loose. Pick one up.", then "Stand them up again" in its place.
- Account buttons: "Save opening" or "Save line", then "Saved". "I play this", then "You play this". The page is called Me.
- Sign-in promise: "Your email is only for signing in. Other players never see it." With Google switched on, add: "Google gives us an account number, not your email."
- Sign-in form: "Create account" first, with "Already have an account? Sign in". Wrong details: "That email and password don't match an account here."
- Account server down: "Accounts aren't available right now. Try again in a minute. Everything else still works."
- Playing now: Primary is your first choice, secondary is your backup. Slots are As White, Against 1.e4, Against anything else, each with a line saying what that means.
- Community: the page is called Community (Players on phones, where the menu is tight). Nobody listed: "Nobody's here yet." No match: "Nobody here fits that." The switch is "Show me in the community" and always says what others will see, with nothing left out.
- Chess.com: "We'll never ask for your Chess.com password." Results are plain counts: "9 games: won 6, drew 0, lost 3".
- Wrong move in Learn: "Not this one." then what the piece needs to do, then "Show me".
- Opening page choices: "See every move, and the reason for it." / "Follow the arrows, then play it from memory." / "You move Black. The board shows how to answer."
- Try replies: always White or Black, never "you", because the visitor picks moves for the other side. "Pick a move for Black. We'll show how White answers." "What does Black play next?" "Black played 3...c5", then "White answers 4.e3", each with why. "Other ways White could have answered". A move with no answer is marked "The book ends here" in the list. Out of book: "The book doesn't know this position." No book yet: "The book didn't load. We'll keep trying." A game that ends: "That's checkmate. Black wins."
- History: the section is "Where it comes from", linked as "The story behind it". Plain facts, dated where known. When a story is doubtful, say so or leave it out.
- Forms: a box is checked when you leave it, never while you type, and each message says how to fix it. "Did you mean someone@gmail.com?" "3 more characters to go."
- Me page: "Make it yours" opens the choices, "Saved." once the account confirms, "Start over" puts it all back. With one piece left: "The board needs at least one."
- Buttons at work say what they're doing, then that it's done, in one or two words: "Saving", "Saved". "Creating it", "You're in". "Sending", "Sent". The full list is in `src/lib/press.ts`.
- Captions under an opening's picture: one or two short sentences saying what it is and how it belongs to the story. "Big Ben, for the London tournament of 1922." Only what's on record.
- Tip jar: "Everything here is free, with no ads." "A knight is worth 3 points, so that's $3." "Nobody can put a number on a king, so you choose." Footer: "Enjoying it? Leave a tip". Say who gets the money, who takes the payment, and that a tip unlocks nothing. "Tip $3" only when the amount goes along with the link. Otherwise the button is "Go to Ko-fi", with "Choose $3 on Ko-fi." Never say how many people have tipped, or suggest anyone owes one.
- 404: "This page is out of book."
- Empty filter result: "Nothing in the book fits all of that." with a button to clear filters.
- Username: "Take out the “!”. Letters, numbers, - and _ are fine. Try kingpawn." "king-pawn is free. Press Save name to take it."
- Chess.com check: the button says "Looking", then "Linked" or "Not there yet". Under it: "Last checked at 4:12 PM, and it isn't there yet." Ratings are named Bullet, Blitz and Rapid.
- Long lists: "Show 40 more", always with the real number, then "Show fewer".
