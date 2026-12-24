import { readFileSync } from "node:fs";
import { normalize } from "./text.ts";

/** Word vectors, stored as one int8 matrix plus one scale per word. No model runs at search time. */
export class WordTable {
  readonly dim: number;
  /** Sorted, so that a word is found by halving the list and nothing has to be built on loading. */
  private readonly words: string[];
  /** 0 for the most common word. */
  private readonly ranks: Uint32Array;
  private readonly weights: Float32Array;
  private readonly rows: Int8Array;

  constructor(words: string[], dim: number, ranks: Uint32Array, weights: Float32Array, rows: Int8Array) {
    this.words = words;
    this.dim = dim;
    this.ranks = ranks;
    this.weights = weights;
    this.rows = rows;
  }

  static load(base: string): WordTable {
    const words = readFileSync(`${base}.words`, "utf8").split("\n");
    const bin = new Uint8Array(readFileSync(`${base}.bin`));
    const dim = new Uint32Array(bin.buffer, 0, 1)[0];
    const n = words.length;
    return new WordTable(words, dim, new Uint32Array(bin.buffer, 4, n), new Float32Array(bin.buffer, 4 + 4 * n, n),
      new Int8Array(bin.buffer, 4 + 8 * n, n * dim));
  }

  private find(word: string): number | undefined {
    let lo = 0;
    let hi = this.words.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (this.words[mid] === word) return mid;
      if (this.words[mid] < word) lo = mid + 1;
      else hi = mid - 1;
    }
    return undefined;
  }

  has(word: string): boolean {
    return this.find(word) !== undefined;
  }

  /** How much a word says: near 0 for "the", near 1 for "mischief". */
  weight(word: string): number {
    const i = this.find(word);
    return i === undefined ? 1 : this.weights[i];
  }

  /** Unit vector of a known word. */
  vector(word: string): Float32Array | undefined {
    const i = this.find(word);
    if (i === undefined) return undefined;
    return normalize(Float32Array.from(this.rows.subarray(i * this.dim, (i + 1) * this.dim)));
  }

  private hasVector(i: number): boolean {
    return this.rows.subarray(i * this.dim, (i + 1) * this.dim).some((x) => x !== 0);
  }

  /**
   * How much of a phrase some of its words make up, from 0 to 1, as if every word pointed in a
   * direction of its own. "ghosted" is nearly all of "ghosted me".
   */
  share(text: string, part: (word: string) => boolean): number {
    let of = 0;
    let all = 0;
    for (const word of text.split(" ")) {
      const known = this.resolve(word);
      const weight = known === undefined ? 1 : this.weight(known) ** 2;
      all += weight;
      if (part(word)) of += weight;
    }
    return Math.sqrt(of / all);
  }

  /** How much of a phrase its vector stands for: less than 1 when a word has none. */
  coverage(text: string): number {
    return this.share(text, (word) => {
      const known = this.resolve(word);
      return known !== undefined && this.hasVector(this.find(known)!);
    });
  }

  /** A phrase as one unit vector: its words averaged, the telling ones counting most. */
  embed(text: string): Float32Array | undefined {
    const words = text.split(" ").map((w) => this.resolve(w)).filter((w) => w !== undefined);
    if (!words.length) return undefined;
    const sum = new Float32Array(this.dim);
    for (const w of words) addScaled(sum, this.vector(w)!, this.weight(w));
    return sum.some((x) => x !== 0) ? normalize(sum) : undefined;
  }

  /**
   * The known spelling of a word: itself, stretched letters collapsed ("yayyyy"), or the most
   * common word one edit away ("tonge"). The vocabulary has misspellings of its own, which are in
   * the table without a vector ("exhuasted"). Those only change for a plain slip, because real
   * slang can lack a vector too ("ghosted").
   */
  resolve(word: string): string | undefined {
    const known = this.find(word);
    if (known !== undefined && this.hasVector(known)) return word;
    if (known === undefined) {
      const collapsed = this.mostCommon(["$1$1", "$1"].map((run) => word.replace(/(.)\1{2,}/g, run)));
      if (collapsed !== undefined) return collapsed;
    }
    const other = word.length < 4 || word.length > LONGEST ? undefined : this.mostCommon(known === undefined ? edits(word) : slips(word));
    return other ?? (known === undefined ? undefined : word);
  }

  private mostCommon(words: Iterable<string>): string | undefined {
    let best: number | undefined;
    for (const word of words) {
      const i = this.find(word);
      if (i !== undefined && (best === undefined || this.ranks[i] < this.ranks[best])) best = i;
    }
    return best === undefined ? undefined : this.words[best];
  }
}

/** Longer than any real word. Trying every one-letter change of a pasted blob takes seconds. */
const LONGEST = 30;
const LETTERS = "abcdefghijklmnopqrstuvwxyz";

function* edits(word: string): Generator<string> {
  for (let i = 0; i <= word.length; i++) {
    const a = word.slice(0, i);
    const b = word.slice(i);
    if (b) yield a + b.slice(1);
    if (b.length > 1) yield a + b[1] + b[0] + b.slice(2);
    for (const c of LETTERS) {
      yield a + c + b;
      if (b) yield a + c + b.slice(1);
    }
  }
}

/** The words this could be with a letter left out, doubled or swapped with the next one. */
function* slips(word: string): Generator<string> {
  for (let i = 1; i <= word.length; i++) {
    const a = word.slice(0, i);
    const b = word.slice(i);
    if (b && b[0] === word[i - 1]) yield a + b.slice(1);
    if (b.length > 1) yield a + b[1] + b[0] + b.slice(2);
    for (const c of LETTERS) yield a + c + b;
  }
}

export function dot(a: Float32Array, b: Float32Array): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

export function addScaled(into: Float32Array, v: Float32Array, k: number): void {
  for (let i = 0; i < into.length; i++) into[i] += k * v[i];
}
