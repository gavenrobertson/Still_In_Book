// The three openings we suggest first: one for each job. Used on the home and practice pages.
export const STARTERS = [
  { slug: "italian-game", job: "When you're White", then: "Play 1.e4. If Black answers e5, bring out a knight and a bishop, and you're there.", swap: "london-system" },
  { slug: "caro-kann-defense", job: "When White plays 1.e4", then: "Answer c6, then d5. You get a solid center and an easy bishop.", swap: "french-defense" },
  { slug: "queens-gambit-declined", job: "When White plays 1.d4", then: "Answer d5, and meet c4 with e6. Then develop behind your pawns and castle.", swap: "slav-defense" },
] as const;
