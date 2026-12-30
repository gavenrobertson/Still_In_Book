# Plan: show more, show fewer

## Goal
Every long list of lines opens smoothly and can be folded back, so looking at more of them is never a one-way trip.

## Approach
- One helper, `fold` in `src/lib/list.ts`, for all of them: named lines on Openings, an opening's groups, its replies and connections, the moves on Explore and the home page, and saved openings on Me and on players' pages.
- **More:** the list unrolls, eased in and out. Each new line is ruled from left to right, one just after the other.
- **Fewer:** the list rolls up into its lower edge. That edge and the button stay where they are on the screen, so the page doesn't jump. However many lines go, only a screenful is seen moving.
- The button's arrow turns over. The last rows thin out as before.
- An opening's replies and connections get the same soft edge and button as its other lists.
- Reduced motion: no animation, and the button still stays in place.

## Risks / open questions
- The players in Community aren't lines, so that list keeps its plain "Show more".

## Done when
- [x] Screenshots at 375 / 768 / 1440 reviewed, flaws fixed
- [x] `scripts/slop-scan.sh` clean
- [x] Defaults and bans checked by eye
- [x] Real copy in
