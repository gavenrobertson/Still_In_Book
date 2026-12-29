// Which usernames we allow. Other players see them, some of them children.
// Letters and numbers that look alike are read as one: 1, l and i all count as i, and so on.
const LOOKS: Record<string, string> = { "0": "o", "1": "i", l: "i", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b" };
const plain = (s: string) => s.toLowerCase().replace(/[0134578l]/g, (c) => LOOKS[c] ?? "").replace(/(.)\1\1+/g, "$1");
const list = (words: string) => words.split(" ").map(plain);

/** Kept back so nobody can pass as us or as Chess.com. */
const RESERVED = list("admin administrator mod moderator official support help staff system root owner stillinbook chess lichess me you anonymous deleted");
const RESERVED_WORDS = list("admin administrator mod moderator official support staff");
const RESERVED_ANYWHERE = list("stillinbook chesscom moderator administrator");
/** Refused anywhere in a name, however it's spaced or spelled. */
const ANYWHERE = list("fuck shit cunt bitch nigg faggot whore slut porn paedo pedophil hitler nazi penis vagina dildo blowjob bastard asshole arsehole killyourself cocksuck dickhead bigdick bigcock hugedick motherf wanker");
/** Refused only as a whole word, because they turn up inside ordinary ones. */
const WORDS = list("ass arse cock dick cum tit fag rape rapist wank kys sex sexy pedo spic chink kike coon gook tranny retard nude piss twat prick kkk").flatMap((w) => [w, `${w}s`]);
/** Real names and plain phrases that happen to contain one of those. */
const FINE = list("harshit akshit ishit moshit matsushita pushit washit crashit smashit ignazi monazi snigger niggl");

/** Why a username can't be used, or nothing if it can. */
export function wrongName(name: unknown) {
  if (typeof name !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_-]{2,19}$/.test(name)) return "Use 3 to 20 letters, numbers, - or _, starting with a letter or number.";
  // "dick99" and "Big_Dick" are caught; "Dickens" and "peacock" are fine.
  const words = name.replace(/([a-z])([A-Z])/g, "$1 $2").split(/[-_ ]+/).flatMap((w) => [plain(w), plain(w.replace(/^\d+|\d+$/g, ""))]);
  const whole = plain(name.replace(/[-_]/g, "")), run = FINE.reduce((s, w) => s.replaceAll(w, " "), whole);
  if (RESERVED.includes(whole) || RESERVED_ANYWHERE.some((w) => whole.includes(w)) || words.some((w) => RESERVED_WORDS.includes(w))) return "That name is kept back. Try another.";
  if (ANYWHERE.some((w) => run.includes(w)) || words.some((w) => WORDS.includes(w)) || WORDS.includes(whole)) return "Other players would see that name. Try another.";
  return "";
}
