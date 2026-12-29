// Which usernames we allow. Other players see them, some of them children.
const RESERVED = /^(admin|administrator|mod|moderator|official|support|help|staff|system|root|owner|stillinbook|chesscom|chess|lichess|me|you|anonymous|deleted)$/;
/** Refused anywhere in a name, however it's spaced or spelled with numbers. */
const ANYWHERE = ["fuck", "shit", "cunt", "bitch", "nigg", "faggot", "whore", "slut", "porn", "paedo", "pedophil", "hitler", "nazi", "penis", "vagina", "dildo", "blowjob", "bastard", "asshole", "arsehole", "killyourself"];
/** Refused only as a whole word, because they turn up inside ordinary ones. */
const WORDS = ["ass", "arse", "cock", "dick", "cum", "tit", "tits", "fag", "rape", "rapist", "wank", "wanker", "kys", "sex", "sexy", "pedo", "spic", "chink", "kike", "coon", "gook", "tranny", "retard", "nude", "nudes", "piss", "twat", "prick", "kkk"];
const LOOKS: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b" };
const plain = (s: string) => s.toLowerCase().replace(/[0134578]/g, (c) => LOOKS[c] ?? "");

/** Why a username can't be used, or nothing if it can. */
export function wrongName(name: unknown) {
  if (typeof name !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_-]{2,19}$/.test(name)) return "Use 3 to 20 letters, numbers, - or _, starting with a letter or number.";
  const run = plain(name).replace(/[-_]/g, "");
  if (RESERVED.test(name.toLowerCase().replace(/[-_]/g, ""))) return "That name is kept back. Try another.";
  // "dick99" and "Big_Dick" are caught; "Dickens" and "peacock" are fine.
  const words = name.replace(/([a-z])([A-Z])/g, "$1 $2").split(/[-_ ]+/).flatMap((w) => [plain(w), w.toLowerCase().replace(/^\d+|\d+$/g, "")]);
  if (ANYWHERE.some((w) => run.includes(w)) || words.some((w) => WORDS.includes(w)) || WORDS.includes(run)) return "Other players would see that name. Try another.";
  return "";
}
