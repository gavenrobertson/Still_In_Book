import { positionCode } from "./hash.js";
import { url } from "./text";

type Row = [moves: string, name: number, family: number, eco: string, note?: string];
interface Raw { slugs: string[]; families: string[]; names: string[]; nodes: Row[] }

export interface Position { id: number; name: string; family: string; slug: string; eco: string; note: string }

/** The position graph. Node 0 is the starting position; every node is a position in the book. */
export class Book {
  private next = new Map<number, Map<string, number>>();
  private codes: Map<string, number> | null = null;
  constructor(private raw: Raw) {}

  static async load() {
    const res = await fetch(url("/data/graph.json"));
    if (!res.ok) throw new Error(`Couldn't load the book (${res.status})`);
    return new Book(await res.json());
  }

  /** Book moves from a position, most travelled first. */
  moves(id: number): Map<string, number> {
    let m = this.next.get(id);
    if (!m) {
      const row = this.raw.nodes[id][0];
      m = new Map(row ? row.split(" ").map((s) => { const i = s.lastIndexOf(">"); return [s.slice(0, i), +s.slice(i + 1)] as const; }) : []);
      this.next.set(id, m);
    }
    return m;
  }

  at(id: number): Position {
    const [, name, fam, eco, note] = this.raw.nodes[id];
    return { id, name: this.raw.names[name] ?? "", family: this.raw.families[fam] ?? "", slug: this.raw.slugs[fam] ?? "", eco, note: note ?? "" };
  }

  /** Loads what find() needs. Only worth doing once a game has left the book. */
  async loadCodes() {
    if (this.codes) return;
    const res = await fetch(url("/data/codes.json"));
    if (!res.ok) throw new Error(`Couldn't load the position list (${res.status})`);
    this.codes = new Map((await res.json() as string[]).map((c, i) => [c, i]));
  }
  get canFind() { return !!this.codes; }
  /** The book position that matches a FEN, however the game got there. */
  find(fen: string): number | undefined { return this.codes?.get(positionCode(fen)); }

  /** Node ids along a line. Stops at the first move that isn't in the book. */
  walk(moves: string[]): number[] {
    const ids = [0];
    for (const san of moves) {
      const to = this.moves(ids.at(-1)!).get(san);
      if (to === undefined) break;
      ids.push(to);
    }
    return ids;
  }
}

let loading: Promise<Book> | null = null;
/** One shared download per page; a failed one can be retried. */
export const loadBook = () => (loading ??= Book.load().catch((e) => { loading = null; throw e; }));
