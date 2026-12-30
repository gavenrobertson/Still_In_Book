# Plan: tip jar

## Goal
Someone who enjoys the site can say thanks with money, without anyone being asked for it on the way to the board.

## Approach
- A page of its own at `/tip/`: the red page asks, the white page has a jar. A tip is the size of a piece, by the points players count with: pawn $1, knight $3, rook $5, queen $9. A king is priceless, so you choose.
- The piece you pick drops into the jar. No script.
- One line in the footer of every page. No pop-ups, nothing in the menu, nothing in the first screen: the one action stays the board.
- Payment happens on the owner's own page at PayPal, Ko-fi, Buy Me a Coffee or Stripe. We never handle a card. PayPal.Me takes the amount in its address; for the others the page says what to type.
- Closed until `LINK` in `src/lib/tip.ts` has an address. Until then there's no page and no link to it. `TIP_LINK=https://... npm run build` opens it for one build.

## Risks / open questions
- The address the money goes to: the owner has to supply it.

## Done when
- [ ] Screenshots at 375 / 768 / 1440 reviewed, flaws fixed
- [ ] `scripts/slop-scan.sh` clean
- [ ] Defaults and bans checked by eye
- [ ] Real copy in
- [ ] The owner's address in, and one real tip sent through it
