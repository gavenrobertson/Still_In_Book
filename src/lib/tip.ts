// The tip jar. It's closed, with no page and no link to it, until there's an address here for the money to go to.
// Any service with a page of its own works: PayPal.Me, Ko-fi, Buy Me a Coffee, or a Stripe payment link.

/** The owner's payment page, such as "https://www.paypal.com/paypalme/name". Never a secret: it's shown to everyone. */
const LINK = "";

const link = typeof process !== "undefined" && process.env.TIP_LINK || LINK;
export const open = !!link;

const NAMES: Record<string, string> = { "paypal.me": "PayPal", "paypal.com": "PayPal", "ko-fi.com": "Ko-fi", "buymeacoffee.com": "Buy Me a Coffee", "stripe.com": "Stripe" };

/** Who takes the payment, and the address for a number of dollars (none: the visitor picks). `exact` is false when they have to type it there. */
export function pay(dollars?: number, to = link) {
  const u = new URL(to), host = u.hostname.replace(/^www\./, "");
  if (u.protocol !== "https:") throw new Error("The tip link has to start with https://");
  const known = Object.keys(NAMES).find((h) => host === h || host.endsWith(`.${h}`)), where = known ? NAMES[known] : host;
  // PayPal.Me takes the amount and the currency at the end of its address. The others don't say they do, so nothing is promised.
  const exact = host === "paypal.me" || (host === "paypal.com" && /^\/paypalme\/[^/]+/i.test(u.pathname));
  if (exact && dollars) u.pathname = `${u.pathname.replace(/\/$/, "")}/${dollars}USD`;
  return { where, href: u.href, exact };
}

/** A tip is the size of a piece: the points every player counts by. The king has none. */
export const TIPS: { piece: string; name: string; dollars?: number; why: string }[] = [
  { piece: "p", name: "Pawn", dollars: 1, why: "A pawn is worth 1 point, so that's $1." },
  { piece: "n", name: "Knight", dollars: 3, why: "A knight is worth 3 points, so that's $3." },
  { piece: "r", name: "Rook", dollars: 5, why: "A rook is worth 5 points, so that's $5." },
  { piece: "q", name: "Queen", dollars: 9, why: "A queen is worth 9 points, so that's $9." },
  { piece: "k", name: "King", why: "Nobody can put a number on a king, so you choose." },
];
