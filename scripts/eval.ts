// Scores the engine on the user's examples, before teaching and after teaching a random half.
// node scripts/eval.ts cold | reviews [list] | leak | taught <splits> [<first split>] [fix|link]
import { readFileSync } from "node:fs";
import { Engine, plain, type Lesson } from "../src/engine.ts";
import { buildMeanings } from "../src/meanings.ts";
import { WordTable } from "../src/table.ts";

const read = <T>(path: string): T => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));
const ROW = 8;
/** The picker hides anything below this. */
const NOTHING = 0.6;

interface Example { query: string; emojis: string[] }
const examples = read<Example[]>("test/user-examples.json");
const rephrasings = read<Record<string, string[]>>("test/rephrasings.json");
const ordinary = [...new Map(read<{ query: string; anyOf: string[] }[]>("test/ordinary-searches.json").map((o) => [o.query, o])).values()];
const table = WordTable.load(new URL("../data/table", import.meta.url).pathname);
const meanings = buildMeanings(table, read("data/emoji.json"));
const engine = (lessons: Lesson[] = []) => new Engine(table, meanings, lessons);

const firstRow = (e: Engine, q: string) => e.search(q, ROW).map((h) => plain(h.emoji));
/** Share of the wanted emoji that are in the first row. */
const share = (e: Engine, q: string, want: string[]) => {
  const row = firstRow(e, q);
  return want.filter((x) => row.includes(plain(x))).length / Math.min(want.length, ROW);
};
const opens = (e: Engine, q: string, want: string[]) => (want.map(plain).includes(firstRow(e, q)[0]) ? 1 : 0);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const pct = (x: number) => `${Math.round(100 * x)}%`.padStart(4);
/** Ordinary searches accept any of several emoji, so one in the row is enough. */
const found = (e: Engine) => ordinary.filter((o) => share(e, o.query, o.anyOf) > 0).map((o) => o.query);
const ordinaryFirst = (e: Engine) => mean(ordinary.map((o) => opens(e, o.query, o.anyOf)));
const teachAll = (xs: Example[], kind: Lesson["kind"] = "fix"): Lesson[] => xs.map((x, at) => ({ kind, ...x, at }));

const [mode, splits, from = "0", kind = "fix"] = process.argv.slice(2);
if (mode === "cold") {
  const e = engine();
  for (const x of examples) console.log(pct(share(e, x.query, x.emojis)), x.query.padEnd(15), firstRow(e, x.query).join(" "));
  console.log("examples: wanted emoji in the first row", pct(mean(examples.map((x) => share(e, x.query, x.emojis)))));
  const g = found(e);
  console.log(`ordinary searches (${ordinary.length}): one in the first row`, pct(g.length / ordinary.length), "| first", pct(ordinaryFirst(e)),
    "| missed:", ordinary.filter((o) => !g.includes(o.query)).map((o) => o.query).join(", ") || "none");
  const t = performance.now();
  for (const o of ordinary) e.search(o.query);
  console.log("ms per search", ((performance.now() - t) / ordinary.length).toFixed(1));
} else if (mode === "reviews") {
  // Searches that other models wrote without seeing any result, each with the emoji they'd accept.
  const e = engine();
  const groups = new Map<string, { first: number; row: number; shown: number; of: number }>();
  for (const x of read<{ from: string; query: string; anyOf: string[] }[]>("test/review-searches.json")) {
    const want = x.anyOf.map(plain);
    const hits = e.search(x.query, ROW).filter((h) => h.score >= NOTHING);
    const at = hits.findIndex((h) => want.includes(plain(h.emoji)));
    for (const name of [x.from.replace(/,.*/, ""), "all"]) {
      const g = groups.get(name) ?? { first: 0, row: 0, shown: 0, of: 0 };
      groups.set(name, { first: g.first + Number(at === 0), row: g.row + Number(at >= 0), shown: g.shown + Number(hits.length > 0), of: g.of + 1 });
    }
    if (splits === "list") console.log(at === 0 ? "first" : at > 0 ? "row  " : "MISS ", x.query.padEnd(24), hits.map((h) => `${h.emoji} ${h.score.toFixed(2)}`).join("  "));
  }
  for (const [name, g] of groups) console.log(name.padEnd(9), `of ${g.of}:`, `first ${pct(g.first / g.of)}`, `in the row ${pct(g.row / g.of)}`, `anything shown ${pct(g.shown / g.of)}`);
} else if (mode === "leak") {
  // Teaches every example, then counts how much the ordinary searches' first rows change.
  const cold = engine();
  const e = engine(teachAll(examples));
  const rows = ordinary.map((o) => ({ query: o.query, before: firstRow(cold, o.query), after: firstRow(e, o.query) }));
  const replaced = mean(rows.map((r) => r.after.filter((x) => !r.before.includes(x)).length));
  console.log(`emoji replaced per row of ${ROW}: ${replaced.toFixed(2)}`);
  for (const r of rows) if (r.before[0] !== r.after[0]) console.log(`first result of "${r.query}": ${r.before[0]} -> ${r.after[0]}`);
  console.log("rephrasings", pct(mean(examples.flatMap((x) => rephrasings[x.query].map((q) => share(e, q, x.emojis))))));
} else {
  const cold = engine();
  const coldFound = found(cold);
  const rows: Record<string, number[]> = {};
  const add = (k: string, v: number) => (rows[k] ??= []).push(v);
  const lost = new Set<string>();
  for (let s = Number(from); s < Number(from) + Number(splits); s++) {
    const order = shuffle(examples, s + 1);
    const taught = order.slice(0, Math.floor(order.length / 2));
    const rest = order.slice(taught.length);
    const e = engine(teachAll(taught, kind as Lesson["kind"]));
    const re = taught.flatMap((x) => rephrasings[x.query].map((q) => [q, x.emojis] as const));
    for (const [when, g] of [["before", cold], ["after", e]] as const) {
      add(`taught searches, ${when}`, mean(taught.map((x) => share(g, x.query, x.emojis))));
      add(`taught, wanted emoji first, ${when}`, mean(taught.map((x) => opens(g, x.query, x.emojis))));
      add(`rephrasings, ${when}`, mean(re.map(([q, w]) => share(g, q, w))));
      add(`untaught half, ${when}`, mean(rest.map((x) => share(g, x.query, x.emojis))));
      add(`ordinary searches, first, ${when}`, ordinaryFirst(g));
    }
    const now = found(e);
    for (const q of coldFound) if (!now.includes(q)) lost.add(q);
  }
  console.log(`${splits} random halves, taught with a ${kind}`);
  for (const [k, v] of Object.entries(rows).sort()) console.log(" ", k.padEnd(36), pct(mean(v)));
  console.log("  ordinary searches lost:", [...lost].join(", ") || "none");
}

function shuffle<T>(xs: T[], seed: number): T[] {
  const out = [...xs];
  let state = seed * 2654435761;
  for (let i = out.length - 1; i > 0; i--) {
    state = (Math.imul(state ^ (state >>> 15), 1 | state) + 0x6d2b79f5) >>> 0;
    const j = state % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
