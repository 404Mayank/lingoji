import { readFileSync, writeFileSync } from "node:fs";
import type { EmojiEntry } from "./engine.ts";
import { normalize, tokenize } from "./text.ts";
import type { WordTable } from "./table.ts";

/** A phrase that matches only as typed, never by closeness, counts this much. */
const LOOSE_WEIGHT = 0.75;

/**
 * Every built-in meaning, laid out so that it loads without any work: each distinct phrase once,
 * and which emoji share it. The first `rows` phrases have a vector; the rest are only ever loose.
 */
export interface Meanings {
  emojis: string[];
  names: string[];
  /** Emoji to show before anything is typed. */
  browse: { title: string; emojis: string[] }[];
  texts: string[];
  rows: number;
  dim: number;
  /** One int8 row per phrase, with the scale that makes it a unit vector. */
  matrix: Int8Array;
  scales: Float32Array;
  /** Phrase `id` belongs to `owners[from[id]]` up to `owners[from[id + 1]]`. */
  from: Uint32Array;
  owners: Uint16Array;
  /** How much the phrase counts for that emoji. Negative when it is loose. */
  weights: Float32Array;
}

export function buildMeanings(table: WordTable, entries: EmojiEntry[]): Meanings {
  const ids = new Map<string, number>();
  const texts: string[] = [];
  const shared: [emoji: number, weight: number][][] = [];
  const add = (text: string, emoji: number, weight: number) => {
    let id = ids.get(text);
    if (id === undefined) {
      id = texts.push(text) - 1;
      ids.set(text, id);
      shared.push([]);
    }
    shared[id].push([emoji, weight]);
  };
  entries.forEach((entry, emoji) => {
    const own = new Map<string, number>();
    for (const [phrase, weight] of [[entry.name, 1] as const, ...entry.phrases]) {
      const text = tokenize(phrase).join(" ");
      if (text) own.set(text, Math.max(weight, own.get(text) ?? 0));
    }
    for (const [text, weight] of own) add(text, emoji, weight);
  });
  const rows = texts.length;
  entries.forEach((entry, emoji) => {
    for (const phrase of entry.loose ?? []) {
      const text = tokenize(phrase).join(" ");
      if (text) add(text, emoji, -LOOSE_WEIGHT);
    }
  });

  const { dim } = table;
  const matrix = new Int8Array(rows * dim);
  const scales = new Float32Array(rows);
  for (let id = 0; id < rows; id++) {
    const vector = table.embed(texts[id]);
    if (!vector) continue;
    const peak = vector.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
    const row = matrix.subarray(id * dim, (id + 1) * dim);
    row.set(vector.map((x) => Math.round((x / peak) * 127)));
    scales[id] = 1 / Math.sqrt(row.reduce((s, x) => s + x * x, 0));
  }

  const from = new Uint32Array(texts.length + 1);
  shared.forEach((s, id) => {
    from[id + 1] = from[id] + s.length;
  });
  const flat = shared.flat();
  const groups = new Map<string, string[]>();
  for (const e of entries) if (e.browse) groups.set(e.browse, [...(groups.get(e.browse) ?? []), e.emoji]);
  return {
    emojis: entries.map((e) => e.emoji),
    names: entries.map((e) => e.name),
    browse: [...groups].map(([title, emojis]) => ({ title, emojis })),
    texts, rows, dim, matrix, scales, from,
    owners: Uint16Array.from(flat, (o) => o[0]),
    weights: Float32Array.from(flat, (o) => o[1]),
  };
}

/** The names and the emoji to show first. Loads in about a millisecond, without the rest. */
export function loadNames(base: string): Pick<Meanings, "emojis" | "names" | "browse"> {
  return JSON.parse(readFileSync(`${base}.json`, "utf8"));
}

const ARRAYS = ["from", "scales", "weights", "owners", "matrix"] as const;

export function saveMeanings(base: string, m: Meanings): void {
  const { emojis, names, browse, rows, dim } = m;
  const lengths = Object.fromEntries(ARRAYS.map((k) => [k, m[k].length]));
  writeFileSync(`${base}.json`, JSON.stringify({ emojis, names, browse, rows, dim, lengths }));
  writeFileSync(`${base}.texts`, m.texts.join("\n"));
  writeFileSync(`${base}.bin`, Buffer.concat(ARRAYS.map((k) => Buffer.from(m[k].buffer, m[k].byteOffset, m[k].byteLength))));
}

export function loadMeanings(base: string): Meanings {
  const { lengths, ...meta } = JSON.parse(readFileSync(`${base}.json`, "utf8"));
  const file = readFileSync(`${base}.bin`);
  // Small files come from a shared pool at any offset, and the arrays need an aligned one.
  const bytes = file.byteOffset % 4 ? new Uint8Array(file).buffer : file.buffer;
  let at = file.byteOffset % 4 ? 0 : file.byteOffset;
  const take = <T>(type: { new (b: ArrayBuffer, at: number, n: number): T; BYTES_PER_ELEMENT: number }, n: number): T => {
    const out = new type(bytes as ArrayBuffer, at, n);
    at += n * type.BYTES_PER_ELEMENT;
    return out;
  };
  return {
    ...meta,
    texts: readFileSync(`${base}.texts`, "utf8").split("\n"),
    from: take(Uint32Array, lengths.from),
    scales: take(Float32Array, lengths.scales),
    weights: take(Float32Array, lengths.weights),
    owners: take(Uint16Array, lengths.owners),
    matrix: take(Int8Array, lengths.matrix),
  };
}
