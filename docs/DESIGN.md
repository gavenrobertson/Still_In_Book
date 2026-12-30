# Design system: Still in Book

> Every screen follows this file. Change it on purpose, never by drift.

## Direction
A two-colour printed opening manual from the 1970s, made playable: flat red panels, white pages, warm black ink, heavy rounded headlines, boards with solid red squares, and a diagonal hatch for whatever is out of book.

Screens with a board are laid out as an open book: a red page with the words, a white page with the board.

**Reference:** the logo (flat red, white cut-outs, soft small corners) and two-colour chess manuals (one ink plus one red, hatched squares, ruled move lists). Take the ink limits, and keep the hatch for warnings, not the boards. Don't take the cramped layouts.

**Directions considered and rejected:** "Walnut and brass" (wood textures, serif display) and "dark analysis dashboard" (near-black, neon accent) are what every other chess site does. "Tournament score sheet" was the runner-up: its ruled, numbered move columns survive in the move list. The owner chose the book over the score sheet and a night board. They later asked for a dark mode as well, so it's the same book read by lamplight, not a dashboard: see Light and dark.

## Tokens
```css
:root {
  --red:        oklch(53.1% 0.183 30.3);  /* logo #bf2f1f: panels, primary action, current move */
  --red-deep:   oklch(41% 0.15 30);       /* red text on tints, hover on red */
  --red-square: oklch(76% 0.105 32);      /* dark squares on every board */
  --red-soft:   oklch(95% 0.025 32);      /* text on red panels that isn't the headline */
  --red-line:   oklch(68% 0.135 30);      /* rules drawn on red panels */
  --red-field:  oklch(47.5% 0.168 30);    /* the darker squares of the red page on the home screen */
  --red-wash:   oklch(95.5% 0.018 32);    /* selected rows, quiet panels */
  --ink:        oklch(21.3% 0.024 32.5);  /* logo #231512 */
  --ink-square: oklch(29% 0.024 32.5);    /* squares on ink still to be filled */
  --ink-soft:   oklch(42% 0.03 30);
  --paper:      oklch(100% 0 0);
  --paper-deep: oklch(96.8% 0.006 30);
  --line:       oklch(85% 0.015 30);
  --line-strong: oklch(58% 0.03 30);      /* borders of controls, 3:1 on paper */

  --white:      oklch(100% 0 0);          /* white pieces and other fixed whites: never swaps with the page */
  --black:      oklch(21.3% 0.024 32.5);  /* black pieces, the footer, the shade behind a pop-up: never swaps */
  --outline:    var(--black);             /* the line round a black piece: pale on the dark page */
  --focus:      var(--ink);               /* the keyboard's ring: paper on red pages and the footer */
  --red-page:   oklch(53.1% 0.183 30.3);  /* whole red pages, when they're drawn by something that isn't red itself */
  /* --arrow: the small red arrow on a select (see tokens.css) */

  /* --hatch: the diagonal hatch as a tile, red on whatever is behind it (see tokens.css) */
  /* --checks: red squares on paper as a tile, each --check wide (see tokens.css) */

  --font-display: "Gabarito Variable", "Gabarito Stand-in", "Arial Rounded MT Bold", sans-serif;
  --font-body:    "Literata Variable", Georgia, serif;

  --text-xs: 0.8125rem; --text-s: 0.9375rem; --text-m: 1.0625rem; --text-l: 1.375rem;
  --text-xl: clamp(1.75rem, 1.3rem + 1.9vw, 2.75rem);
  --text-2xl: clamp(2.5rem, 1.6rem + 3.9vw, 5rem);
  --text-3xl: clamp(2.75rem, 1.2rem + 6.4vw, 7rem);

  --space-1: 4px;  --space-2: 8px;  --space-3: 12px; --space-4: 20px;
  --space-5: 32px; --space-6: 52px; --space-7: 84px;

  --radius-control: 6px;   /* the logo book's own corner */
  --radius-none: 0;

  --header: 64px;          /* space kept for the menu at the top of a page; 80px from 720px wide */
  --header-slim: 62px;     /* how far down the small island reaches; 68px from 720px wide */
  --shore: 8px;            /* the gap around the island; 12px from 720px wide */

  --ease-out: cubic-bezier(0.2, 0.7, 0.2, 1);
  --ease-settle: cubic-bezier(0.3, 1.2, 0.4, 1);   /* the menu and the opening cards only: goes a touch past, then settles */
  --ease-fall: cubic-bezier(0.33, 0, 0.67, 0.33);  /* speeds up all the way down, then stops */
  --dur-fast: 150ms;
  --dur-move: 260ms;       /* one piece moving one square or eight */
  --dur-reveal: 600ms;
}
```

## Type
- **Display and controls:** Gabarito, 800 to 900 for headlines, 500 to 700 for controls. It has the same letterforms as the logo wordmark, so the page and logo speak with one voice. Move notation is set in it too, with tabular figures.
- **Body:** Literata, a face drawn for reading books on screens. Used for explanations, never for buttons.
- Body line length 60 to 70 characters, at least 16 px on mobile.
- Sentence case everywhere. No all-caps labels.

## Layout
- Spacing comes only from the scale above.
- Grid: 12 columns, max 1360 px. Opening pages keep to the middle of the window at that width, however wide it is. The owner tried a full-width version with a much bigger title and didn't want it, then found the left side too small and the board out of balance with it. So from 1200 px the two are sized as a pair: the board first (up to 900 px), then the red column at about two thirds of it or more, never wider than the board by more than a hair, with a fixed 104 px between them. The pair sits in the middle and the menu is exactly as wide. Type and controls there go up a step (text 20 px, small text 17 px, buttons 52 px), and the title stops at 68 px. The red page is one column of rows and controls, all the same width. The board is always the largest object on a screen that has one.
- Full-bleed red panels alternate with white pages. Two per page at most.
- Rules and space separate things, not cards. A list is a ruled list.
- Radius: `--radius-control` on controls and board corners, 0 on sections. No pills.
- Controls are at least 44 px tall on touch screens.
- On phones the opening's name, the board and its buttons fit one screen, 375 by 667 included.
- On phones held sideways the board and its buttons fit the height of the screen together, and on an opening they stay there while the page scrolls.
- On tablets held upright, from 700 px, Explore and the openings put the moves beside the board, under a name that runs right across. An opening's buttons and facts share the row under them.
- Explore from 900 px: the headline starts level with the board, and the list ends level with the words under it. It shows as many moves as fit there, then "Show more". The owner asked for the two sides to be even.
- Every board has solid dark squares, printed or playable. The owner asked for this. Small ones get a heavier piece outline.
- Home page, first screen: the page is the board. The red page is a field of squares in two reds, the size of the board's and level with its rows, ending on whole squares at the fold and at the pawn's strip. The far left edge can cut a square, as the edge of any page does. The board itself stands on plain white, with no squares around it: the owner found squares running into the board looked bad. The headline, and then the opening's name, sets one line of type per row. A name with a long word steps down in size but keeps to the rows. The moves played sit above the first row. On phones the pawn's walk runs along the top of the board, so every move shows it.
- The menu is an island: a white bar with an ink border, clear of the edges, with the page's own red or squares running up behind it. The current page sits on an ink square. "Sign up" is the one red button in it, and people who are signed in see "Me" instead. On phones the bar holds the whole logo and one button of three lines, which the owner asked for. It opens a second white island under the bar with every link on a ruled row of its own, 52px tall. Held sideways there are two columns and no rules. It slides out from under the bar in 320ms and back the same way, both eased in and out, while the three lines meet in the middle and cross into an X. Escape, a tap outside or the button closes it.
- Links in the menu keep 8px between them on tablets and 20px on wide screens. The ink square and the red button stand 8px clear of the top of the bar and of its checkered edge.
- Opening pages: the choices are set out in the order you make them. First what to do (Watch it, Learn it, Try replies), with one line saying what that does, then the settings it needs, each with its name beside it, then its moves. Adding it to your Me page is a group of its own, underneath.
- Opening pages: "Where it comes from" gives the history and the idea behind the opening, for every opening in the book.
- Me and player pages: the page's top is a stage for your own pieces, on a small solid board. It can be red, black or white. "Make it yours" has a square for each piece, which stands there in its ink when it's on the board and is only an outline when it isn't. Colors have a dab of the color beside their name.
- Home page picks: six large squares, a board and its words by turns, like the board itself. From 768px each board sits beside its words, and from 1240px all six squares show. Narrower than that, one column, board first.

## Color rules
- Two inks. There is no green for "correct" and no amber for "careful": right is ink, wrong is red plus a hatched square plus words.
- Red is for the primary action, the current move and the panels.
- On red: white for headlines, `--red-soft` for supporting text. Never gray.
- On ink (the footer), pieces are white and red. Black ones would disappear. The solid pieces on a black Me page can be black, because they get a white outline there.
- The solid board and pieces use the same flat inks: one flat tone, one flat shade and an outline. No shine, no soft shadow, no blending.

## Motion
The rule: **if something moves, it's a chess piece or it's a line being ruled.**
- Page load: the board sets itself up once, back rank to pawns, under 700 ms. On the home page the set falls onto it from above the screen, a file at a time, in about a second.
- Home page, red page: a black knight lands after the set, always on the same square in the page's bottom corner nearest the board, and stays there. If words need its square, it fades until they're gone.
- Diagrams play themselves from the starting position to the shown position when they scroll into view, once, in about a second.
- Boards on hover: resting on a line opens a 320px board that plays its moves once. It unrolls from the edge nearest the line in 320ms and rolls back up into it in 260ms, both eased in and out. Point at another line and it glides there while its pieces slide back to the start. On touch the same board slides up from the bottom of the screen, and back down. Small boards already on the page play theirs in place, one move at a time, and settle back when the pointer leaves.
- Home page naming section: the board sticks while four short steps scroll by, one move per step. It follows normal scrolling and is under three screens tall.
- Section rules draw from left to right as they enter.
- Home page, first screen: a pawn walks a strip of 37 squares, a starting square and one for each move of the longest line in the book. It steps forward with every book move and back with every take-back. Leave the book and it steps onto a hatched square and falls over, as the king does in the footer. Come back by another move order and it gets up, with the hatched squares left behind it.
- Footer: once its strip of board is on screen, pieces fall onto a strip of board, one per square, and the king lands last and tips over. Once per page view, under 1.5 seconds. They speed up as they fall and stop dead. The home page's set is the only other thing that falls. Once they've landed they're loose: pick one up, throw it, knock the others over. A button stands them up again.
- Tip jar: the piece you pick speeds up as it falls into the jar and stops dead; the one before is lifted out first. The jar uses the opening pictures' inks and outline. Its logo, the same jar with a pawn in it and a red lid, stands beside the footer's link, smaller than the site's own logo and with words the size of the other links, and the pawn hops when you point at the link. Asking for tips stays in the footer: no pop-up, nothing in the menu, nothing while someone is playing or learning.
- Buttons: a press moves the button down 2px straight away, so a tap on a phone is answered before anything loads.
- Openings page: change a filter or the order and the cards glide to their new places, in 460ms. Switching between Openings and Named lines does the same: old rows leave, then the new ones slide into place. Not while typing in the search box.
- Try replies: asks one thing at a time, "What does Black play?", beside a king of that color. Pick from the list or move a piece, and the board answers with the book's most common reply. Pointing at a move in the list draws its arrow. On phones the first few moves are also right under the board, with the take-back arrow beside them. While the board answers, the old choices stay put, dimmed, so nothing jumps under a second press. "Start again" goes back to the opening, "From move 1" to the start of the game. Everything else (other answers, the moves so far) is quieter and below. The opening's name changes as the moves do.
- Me page: your pieces are solid. They hover a little over their squares and turn slowly; the knight looks from side to side instead, because he's thin end-on. The piece you tapped is ringed until you pick its square. Drag one to another square, or drag the board to turn it. "Keep them still" stops the hovering. The board stops drawing when it's off screen.
- The Line menu is the browser's own select, restyled where that's supported: red and white rows like a board, ink for the one you point at, a drawn tick for the one that's picked. It unrolls from its box and rolls back up, both eased in and out, and its arrow turns with it. Elsewhere it's the plain menu in the same colors.
- Who wins: one bar in the colors of the pieces, paper for White, light red for draws, ink for Black, with the three numbers under it. It's always measured against the usual rate for that side, and a gap is only called more or less when it's over a point and too big to be luck. Openings with fewer than 300 games show no rate. The library's "Best win rate" sorts by the same gap, since White wins more overall.
- The story: the heading on its own line, then the picture and the two answers in equal columns that start level, with the bar under the answers.
- A picked choice (Openings or Named lines, Watch it, Learn it or Try replies, White or Black) is a paper square that glides to the one you press.
- A tick draws itself once, when something you asked for is saved or a username is free.
- Forms: a pressed button fills from the left while a small square laps a four-square board beside a word for what it's doing. When the account confirms, the fill finishes in ink, one ring pulses out, a tick draws on its seal, and only then does the form move on. A button that sends a message has a paper plane instead, which flies off. If the answer is no, the button says so where it was pressed. A button keeps room for everything it will say, so nothing beside it moves. It shows for at least half a second, so it never flickers. Something to put right in the form is said at once instead, and a red line is ruled under its box.
- Loading the Me page: after 200ms it shows the shape of "Playing now" in pale squares, and the real thing wipes across it.
- Choosing a username: four bars fill as the name starts right, uses allowed letters, is long enough and is free. A problem is said as what to do next, with a name to press where we can offer one. Save name says why it has nothing to save yet.
- Long lists show the best known first. The last rows thin out into the page, with "Show more" on their edge. The list unrolls, eased in and out, and each new line is ruled from left to right just after the one above. "Show fewer" rolls it up again into its lower edge, which stays where it is on the screen with the button on it, so nobody loses their place. The button's arrow turns over. Back returns to the same place, and the row you came from glows once.
- A row that's pressed turns red at once, while its page is on the way.
- Me page: a removed opening folds away in 240ms, so a second press can't land on the next one.
- Menu: the ink square under the current page glides to the link you point at or tab to, and back again. Its front edge leads and its back edge catches up.
- Five things move that aren't pieces or lines, on purpose:
  - An opening's picture rises from behind its ground line once, in 800ms, like a page in a pop-up book.
  - Pop-ups slide open from their top edge in 380ms and shut the same way in 200ms. Forms change height smoothly when a message appears.
  - The Me page's color. Pick another and it spreads out from the choice you pressed, in 600ms, while the menu holds still. Pieces spin when their color changes, and a piece added in "Make it yours" lands on its square.
  - The menu. Scroll, and the island draws in from full width to a small one in the middle while its checkered edge slides out, in 460ms. It opens again at the top. For someone arriving from elsewhere the whole menu first slides down from the top in one move, 640ms, never cut or stretched. On phones held sideways it stays at the top of the page, so the board gets the full height.
  - Groups of lines and "Make it yours" slide open, so the list below doesn't jump. On phones the Me page's board shrinks at the same pace.
- "The story behind it" glides down to the story, at the browser's own pace.
- Moving between pages swaps the page quickly while the menu holds still.
- Text never fades up. Nothing scales on hover. No bounce, no scrolljacking.
- With `prefers-reduced-motion`, pieces jump straight to position and rules are already drawn. The menu stays full width at the top, and the footer's pieces are already standing. They can still be picked up. The solid pieces stay still until you move them, and choices swap without gliding. Forms change their words and don't wait, except to say no, which stays long enough to read.

## Light and dark
The owner asked for a pawn that switches between the two, with every color properly contrasted. `<html>` gets `.dark`.

- **The page's inks swap.** Paper goes warm black, ink goes warm white, and red words get lighter. Rules keep using `--paper`, `--ink`, `--red` and the rest, and are right in both modes.
- **Printed things keep their inks:** red pages, boards, diagrams, pictures, the footer, the pawn's walk and the color someone chose for their profile. In the dark those inks are a little dimmer, so a white board doesn't glare.
- **Pieces never swap.** Use `--white` and `--black` for them. A black piece straight on the dark page gets a pale outline.
- A story's picture sits on a white plate in the dark, because it's drawn in black line.
- Filled red buttons keep the brand red with white words in both modes. Red words on the dark page use the lighter red.
- **Contrast:** 4.5:1 for words, 3:1 for large words, control borders and icons, in both modes. The site tests measure every word and the keyboard's ring on the drawn pages (`tests/contrast.mjs`). Borders, icons, dialogs and the signed-in pages are checked by eye, so look at those in both modes when they change.
- **The switch:** a white square and a black square in the menu bar, with a pawn on the one that's on, white on white for light and black on black for dark. It follows the device until it's pressed, then remembers. It hops across in 420ms and changes color at the top of the hop, while the new mode spreads out from it in 600ms.

```css
/* ---- dark mode. <html> has .dark (see layouts/Base.astro). The page's own inks swap. ---- */
:root.dark {
  color-scheme: dark;
  --paper:       oklch(20.5% 0.014 32);
  --paper-deep:  oklch(25% 0.016 32);
  --ink:         oklch(94.5% 0.01 40);
  --ink-square:  oklch(86% 0.014 40);
  --ink-soft:    oklch(77% 0.022 35);
  --red:         oklch(73.5% 0.14 31);
  --red-deep:    oklch(79% 0.108 32);
  --red-square:  oklch(50% 0.13 31);
  --red-wash:    oklch(27.5% 0.045 30);
  --line:        oklch(37% 0.022 32);
  --line-strong: oklch(60% 0.03 32);
  --white:       oklch(94.5% 0.008 40);
  --black:       oklch(15.5% 0.014 32);
  --outline:     var(--ink);
  --red-page:    oklch(47.5% 0.168 30);
  --red-field:   oklch(42.5% 0.152 30);
  /* --arrow: the same arrow in this red */
}
/* Whatever is printed keeps the inks it's printed in, a little dimmer: red pages, boards, pictures and the footer. */
:root.dark :is(.on-red, .site-foot, .walk, .board, .diagram, .plate, .profile, .dab) {
  color-scheme: light;
  --paper:       var(--white);
  --paper-deep:  oklch(90% 0.012 32);
  --ink:         var(--black);
  --ink-square:  oklch(25% 0.02 32);
  --ink-soft:    oklch(40% 0.03 30);
  --red:         oklch(47.5% 0.168 30);
  --red-deep:    oklch(37% 0.135 30);
  --red-square:  oklch(72% 0.105 32);
  --red-soft:    oklch(93% 0.025 32);
  --red-line:    oklch(60% 0.13 30);
  --red-wash:    oklch(90% 0.022 32);
  --line:        oklch(80% 0.015 30);
  --line-strong: oklch(55% 0.03 30);
  --outline:     var(--black);
  /* --arrow: back to the red it has in light mode */
}
/* The footer's pieces stand on black, so their red stays bright. */
:root.dark .site-foot { --red: oklch(53.1% 0.183 30.3); }
/* Red things that carry white words, on the dark page. */
:root.dark :is(.btn.primary:not(:disabled, [data-work="no"], [data-work="done"], [aria-disabled]:not([data-work])), .going, .slots [aria-pressed="true"], .peek-moves .on) {
  --red:         oklch(53.1% 0.183 30.3);
  --red-deep:    oklch(47% 0.168 30);
  --paper:       var(--white);
  --ink:         var(--black);
}
```

## Signature
- **The one idea:** book is the part of the game that's already written.
- **Signature feature:** the naming board. The headline is replaced by the opening's name, live, and the pawn's walk shows how far into the book you got.
- **Repeated motif:** the board. Solid red squares on every board, and a checkered edge on the menu and the footer that means "the edge of the board".
- **Warning mark:** the diagonal hatch. It means "out of book", a missed square or "watch out", and nothing else.
- **Pieces:** our own flat set, drawn to match the pawn in the logo.
- **Logo:** an open book in flat colour with a black pawn, drawn by `scripts/build-logo.mjs`. Below about 50px high use the `-small` files, which leave out the printed lines. The tab icon is simpler again.
- **Imagery:** diagrams, and one flat drawing for every opening (`src/data/pictures.mjs`). It's large in "The story behind it", standing on the edge of a board with a caption that says why it's there, and small beside the title, standing on the bar. Where nobody knows the story, it plays on the name or the move, and the caption says so. Named lines with a name worth drawing have their own (`src/data/line-pictures.mjs`): pick the Fried Liver and the picture beside the title becomes a liver in a pan. Red, light red, ink and paper only, with the pieces' outline and soft corners; on the red side the two reds step up a shade so the outline still shows. Point at the small one and it makes one move, up and back down. A phone held sideways has no room for the small one. Animals, food, places and things, never a person's nationality as a joke. No photos.

## Defaults and bans
Why each of these is listed, and what to do instead: `docs/LOOK.md`.

### Defaults: allowed only on purpose
**Type:** Inter, Roboto or Geist · italic serif display headline
**Color:** cream background with serif display or sage green · indigo / violet primaries · gradients and gradient text · glow shadows · pure white
**Components & layout:** stock shadcn/Tailwind styling · large uniform rounding, pills · centered hero + 3 feature cards + CTA · an icon above every heading
**Motion:** fade-up reveals on sections · hover scale

### Chosen on purpose
- White page (#fff) in light mode: the logo's pawn is literally cut out of the red in white, and white pieces have to match the page. It is the page and the light squares, with tinted neutrals beside it. There are no white cards on it.
- Scroll-driven motion on the home page: the owner asked for scroll animation. It is limited to pieces moving and rules drawing, so it demonstrates the product instead of decorating it.
- Falling pieces, loose pieces and an island menu: the owner asked for all three. The island's corners are the same 6px as every control, so it isn't a pill.
- The menu's shrink and glide and the cards' glide are animations from the owner's own library, Frontend Sugar ("Sticky header shrink", "Tab pill glide", "Filter reflow", "Accordion glide", "Dark-mode wipe", "Button to progress", "Checkmark draw", "Modal pop", "Skeleton handoff", "Pulse to confirm", "Send button", "Inline validation", "Errors explain the fix", "Explain disabled buttons", "Show progress", "Smart defaults", "Preserve scroll position", "Prefetch on hover" and "Soft carousel edges"), with its timings. Their curve goes slightly past and settles. Only the menu, the cards and lines, and the picked choice may do that.
- Solid pieces on the Me page: the owner asked for 3D pieces that hover, turn and can be moved. They are the only 3D on the site.
- A hard-edged CSS gradient draws the checks. It has no blending: every edge is a square's edge.
- Cream paper inside the logo: the owner asked for the book to look real. The cream and tan stay in the logo files and are not page colours or tokens.
- A ring that pulses once out of a confirmed button (the scanner calls it a glow shadow): the owner asked for "Pulse to confirm". It is a flat, hard-edged ring in the button's own ink, it plays once, and it is off with reduced motion.
- A soft faded edge under a long list with more to show: the owner asked for "Soft carousel edges". It is a mask on the list's own rows, never a colour laid over them, and it goes when the keyboard is in the rows under it.
- Google's "G" in its own four colours on the sign-in button: Google requires its mark unaltered. The colours live only inside that mark.

### Hard bans
- Emoji as icons
- Pure black `#000`
- Gray text on colored backgrounds
- Nested cards
- Bounce/elastic easing; scrolljacking; animating every element
- Mixed padding, near-miss alignment, text overflow
- Filler copy: "Unleash", "Supercharge", "Seamless", "Elevate", "Empower", "Journey", "Boost your workflow"; any line a competitor could use unchanged

## Feeling fast
- Nothing moves once it's drawn. Late content gets its room first, the footer waits below the screen, and the stand-in font takes up the same width as Gabarito.
- Save and Remove answer at once and tell the account after. If that fails they go back and say why. Anything about privacy, passwords or who can see you waits for the account to confirm.
- Links start loading when they're pointed at, touched or reached with the keyboard. Where the browser can, resting on one gets the whole next page ready, except the account pages.
- The book's data files are kept by the browser for good. Their names change when their contents do.
- When the connection drops, the page keeps trying by itself.
- No spinners or progress bars. Work in hand shows on the button that was pressed, and only the Me page has a loading shape, after 200ms.
