import { loadMeanings, type Meanings } from "./meanings.ts";
import { dot, WordTable } from "./table.ts";
import { plain, tokenize } from "./text.ts";

export { plain } from "./text.ts";

export interface EmojiEntry {
  emoji: string;
  name: string;
  /** One phrase per meaning, with how much it counts, up to 1. The name always counts 1. */
  phrases: [text: string, weight: number][];
  /** Far-fetched phrases. They match only when typed, never by closeness. */
  loose?: string[];
  /** The section this emoji is shown in before anything is typed. */
  browse?: string;
}

/** What gets saved. Everything the engine learns is rebuilt from these. */
export interface Lesson {
  /**
   * "fix": ticked on purpose after a failed search.
   * "link": taught together with a paste, for `query`, which was given up before it.
   * "miss": pasted after `query` was left for another search, which may mean nothing. Only makes a guess.
   * "pick": an ordinary pick from the results.
   * "forget": undoes everything taught for these emoji on this search.
   * "reset": undoes the picks of these emoji, whatever the search. What was taught on purpose stays.
   */
  kind: "fix" | "link" | "miss" | "pick" | "forget" | "reset";
  /** Empty for "reset". */
  query: string;
  emojis: string[];
  /** What was typed to find the emoji. Kept for later; nothing uses it yet. */
  via?: string;
  /** For "miss": where the built-in meanings alone put the emoji for `query`, from 1. */
  place?: number;
  /** False for a pick made while Adaptive learning was off, which confirms and wears down no guess. */
  guessing?: boolean;
  /** Milliseconds since 1970. */
  at: number;
}

export interface Hit {
  emoji: string;
  name: string;
  score: number;
  /** The meaning that matched. */
  phrase: string;
  /** The search it was taught for on purpose, when that lesson is why it is here. */
  learned?: string;
  /** Here on trial, because it was pasted right after this search was left. */
  guess?: boolean;
}

/** One emoji on one search, as the lessons left it. */
export interface Learned {
  query: string;
  emoji: string;
  name: string;
  /** Taught on purpose or by pasting a guess, still a guess, or only moved up by use. */
  how: "taught" | "guess" | "used";
}

/** The results shown side by side at the top. A guess takes the last of these places. */
export const ROW = 8;
/** Below this, a result has nothing to do with the search. */
export const UNRELATED = 0.6;
/**
 * An emoji the user looked for and didn't find usually sits between the first row and this place;
 * one for something else rarely does.
 */
export const NEAR = 40;

/** A second matching meaning adds this share of its score, so built-in meanings reach 1.08 at most. */
const SUPPORT = 0.08;
const PREFIX = 0.9;
/** Applied to closeness when the search is a known phrase of several words, so that "crushed" doesn't beat "crushed it". */
const NOT_WHOLE = 0.9;
/** A known phrase inside a longer search counts this much, times its share of the search. */
const INSIDE = 0.9;
/** Below this, what two phrases don't share isn't worth comparing. */
const CLOSE = 0.6;
/** Applied to an unfinished-word match ("soba") when the search is already a phrase itself ("sob"). */
const UNFINISHED = 0.6;

/** A fix, on the search it was taught for. Above anything links and picks can add up to. */
const FIX = 1.5;
/** How far an older fix drops below a newer one, and between two emoji ticked together. */
const OLDER = 0.05;
const TICK = 0.001;
const LINK_FLOOR = 0.95;
const LINK_STEP = 0.04;
const PICK_FLOOR = 0.9;
const PICK_STEP = 0.03;
/** What picking another emoji takes off the links and picks of the rest. */
const LINK_FADE = 0.3;
const PICK_FADE = 0.5;
/** Links and picks stop adding up here. */
const MOST = 8;

/** How strongly a lesson reaches similar searches. A fix much above 1.3 leaks into unrelated ones. */
const CARRY = { fix: 1.3, link: 1.1, pick: 0.95 };
/** The most a lesson counts for any other search: less than typing an emoji's exact name. */
const CARRY_MAX = 0.95;
/** The same, when the other search has the taught one in it: "feeling mischief" after "mischief". */
const CARRY_MAX_INSIDE = 1.1;

/**
 * How much a miss adds to a guess, from which strength it is shown, and what each pick of another
 * emoji takes off. One near miss is enough, others have to happen on two days, and a guess passed
 * over twice is gone.
 */
const GUESS = { near: 3, far: 1.5, shown: 2, passed: 1, most: 3 };
const DAY = 86_400_000;

/** A lesson for "happy" says nothing about "not happy". */
const NEGATIONS = new Set(["not", "no", "never", "without", "dont", "doesnt", "didnt", "isnt", "aint", "arent", "wasnt"]);

/** The same search with another emoji this soon means the first pick was a mistake. */
const MISCLICK_MS = 120_000;
/** A shorter start could be too many words to say which one was meant. */
const HALF_WORD = 4;

interface Taught {
  fix: number;
  links: number;
  picks: number;
}

interface State {
  emojis: Map<number, Taught>;
  /** Not lessons yet. An emoji the user forgot stays here at -Infinity, so that it isn't guessed again. */
  guesses: Map<number, { strength: number; day: number }>;
}

interface Topic extends State {
  vector?: Float32Array;
}

interface Match {
  best: number;
  rest: number;
  phrase: string;
  learned?: string;
}

type Found = Omit<Hit, "emoji" | "name"> & { emoji: number };

export class Engine {
  private readonly table: WordTable;
  private readonly meanings: Meanings;
  private readonly byEmoji = new Map<string, number>();
  /** Everything the user taught, by search. */
  private readonly topics = new Map<string, Topic>();
  /** `before` is what that search had taught without this pick. Later lessons are added to it too. */
  private lastPick?: { key: string; at: number; emoji: number; before: State };
  private readonly keys = new Map<string, string>();
  private nameTexts?: Set<string>;
  private readonly builtIn = new Map<string, { places: Map<number, number>; known: boolean }>();
  /** Off when the user turned Adaptive learning off. What a guess has already taught stays. */
  guessing = true;

  constructor(table: WordTable, meanings: Meanings, lessons: Lesson[] = []) {
    this.table = table;
    this.meanings = meanings;
    meanings.emojis.forEach((e, i) => this.byEmoji.set(plain(e), i));
    for (const lesson of lessons) this.learn(lesson);
  }

  /** Loads what scripts/build_index.ts wrote. */
  static load(base: string, lessons: Lesson[] = []): Engine {
    return new Engine(WordTable.load(`${base}.table`), loadMeanings(`${base}.meanings`), lessons);
  }

  search(query: string, limit = 40): Hit[] {
    const { emojis, names } = this.meanings;
    const pasted = this.byEmoji.get(plain(query.trim()));
    if (pasted !== undefined) return [{ emoji: emojis[pasted], name: names[pasted], score: 1, phrase: names[pasted] }];

    const text = tokenize(query).join(" ");
    const key = this.keyOf(query);
    if (!key) return [];
    const vector = text ? this.table.embed(text) : undefined;
    const { top, consider } = matches();
    if (text) this.matchMeanings(query, text, vector, consider);
    const own = this.topics.get(key);
    for (const [taughtFor, topic] of this.topics) {
      if (topic === own) continue;
      const words = taughtFor.split(" ");
      if (isNegated(words) !== isNegated(key.split(" "))) continue;
      const inside = ` ${key} `.includes(` ${taughtFor} `);
      const near = Math.max(
        vector && topic.vector ? dot(vector, topic.vector) : 0,
        inside ? this.table.share(key, (w) => words.includes(w)) : 0,
      );
      const most = inside ? CARRY_MAX_INSIDE : CARRY_MAX;
      for (const [emoji, t] of topic.emojis) {
        consider(emoji, taughtFor, Math.min(most, near * carry(t)), onPurpose(t) ? taughtFor : undefined);
      }
    }

    const hits: Found[] = [...top].map(([emoji, t]) => ({ emoji, score: total(t), phrase: t.phrase, learned: t.learned }));
    for (const [emoji, t] of own?.emojis ?? []) {
      let hit = hits.find((h) => h.emoji === emoji);
      if (!hit) hits.push((hit = { emoji, score: 0, phrase: key }));
      hit.score = exact(t, hit.score);
      if (onPurpose(t)) hit.learned = key;
    }
    hits.sort(byScore);
    if (own) this.hold(hits, own, key);
    return hits.slice(0, limit).map((h) => ({ ...h, emoji: emojis[h.emoji], name: names[h.emoji] }));
  }

  /**
   * Keeps the guess, and what a link taught, from sinking below the first row. They take its last
   * places, so that they are seen and never become what Enter pastes.
   */
  private hold(hits: Found[], own: Topic, key: string): void {
    const guess = this.guessFor(own);
    const wanted = [...own.emojis].filter(([, t]) => t.links > 0).map(([emoji]) => ({ emoji, last: ROW }));
    if (guess !== undefined) wanted.push({ emoji: guess, last: ROW - 1 });
    const places = wanted.map(({ emoji, last }) => {
      const at = hits.findIndex((h) => h.emoji === emoji);
      return { emoji, last, at: at < 0 ? Infinity : at };
    });
    // Each one held takes a place, which can push out another that was just inside the row.
    let held: typeof places = [];
    for (;;) {
      const next = places.filter((p) => p.at >= Math.min(p.last, ROW - held.length));
      if (next.length === held.length) break;
      held = next;
    }
    const found = held.map(({ emoji, at }): Found => ({ ...(hits[at] ?? { emoji, score: 0, phrase: key }), ...(emoji === guess && { guess: true }) }));
    const kept = hits.filter((h) => !held.some((p) => p.emoji === h.emoji));
    kept.splice(Math.max(1, ROW - found.length), 0, ...found);
    hits.splice(0, hits.length, ...kept);
  }

  /** The strongest guess for a search, the newest one if several are. */
  private guessFor(topic: Topic): number | undefined {
    if (!this.guessing) return undefined;
    let found: number | undefined;
    let most: number = GUESS.shown;
    for (const [emoji, g] of topic.guesses) if (g.strength >= most) [found, most] = [emoji, g.strength];
    return found;
  }

  /**
   * Where the built-in meanings alone put an emoji for a search, from 1. What was taught is left
   * out, or a guess would confirm itself. Nothing when they don't connect the two at all, or don't
   * know the search: the order of unrelated emoji says nothing.
   */
  place(query: string, emoji: string): number | undefined {
    const id = this.byEmoji.get(plain(emoji));
    return id === undefined || !this.knows(query) ? undefined : this.builtInFor(query).places.get(id);
  }

  /** False for a search the built-in meanings have nothing for. */
  knows(query: string): boolean {
    return this.builtInFor(query).known;
  }

  private builtInFor(query: string): { places: Map<number, number>; known: boolean } {
    const text = tokenize(query).join(" ");
    let found = this.builtIn.get(text);
    if (!found) {
      const { top, consider } = matches();
      if (text) this.matchMeanings(query, text, this.table.embed(text), consider);
      const hits = [...top].map(([emoji, t]) => ({ emoji, score: total(t) })).sort(byScore);
      found = { places: new Map(hits.map((h, i) => [h.emoji, i + 1])), known: hits.length > 0 && hits[0].score >= UNRELATED };
      this.builtIn.set(text, found);
    }
    return found;
  }

  private matchMeanings(
    query: string, text: string, vector: Float32Array | undefined,
    consider: (emoji: number, phrase: string, s: number) => void,
  ): void {
    const { texts, rows, from, owners, weights, scales } = this.meanings;
    const typing = /[\p{L}\p{N}]$/u.test(query) && text.length >= 2;
    const complete = texts.includes(text);
    const words = text.split(" ");
    const inside = ` ${text}`;
    const asTyped = (phrase: string) => {
      if (phrase === text) return 1;
      if (!typing) return 0;
      const starts = phrase.startsWith(text);
      const at = starts ? 0 : phrase.indexOf(inside) + 1;
      if (at === 0 && !starts) return 0;
      const next = phrase[at + text.length];
      const unfinished = complete && next !== undefined && next !== " ";
      return PREFIX * Math.sqrt(text.length / phrase.length) * (unfinished ? UNFINISHED : 1);
    };
    const close = vector && this.compare(vector);
    const trust = this.table.coverage(text) * (complete && words.length > 1 ? NOT_WHOLE : 1);
    const differing = this.differing(words);
    for (let id = 0; id < texts.length; id++) {
      let s = asTyped(texts[id]);
      const loose = s;
      if (id < rows && words.length > 1 && !scales[id] && ` ${text} `.includes(` ${texts[id]} `)) {
        const part = texts[id].split(" ");
        s = Math.max(s, INSIDE * this.table.share(text, (w) => part.includes(w)));
      }
      if (close && id < rows) {
        let near = close[id] * trust;
        if (near > CLOSE && words.length > 1) near = Math.min(near, (near + differing(texts[id])) / 2);
        s = Math.max(s, near);
      }
      if (s <= 0) continue;
      for (let o = from[id]; o < from[id + 1]; o++) {
        consider(owners[o], texts[id], weights[o] < 0 ? loose * -weights[o] : s * weights[o]);
      }
    }
  }

  /**
   * Closeness of only the words that a phrase and the search don't share. Shared words make opposites
   * look alike: "can't stop laughing" and "can't stop crying". 1 when that says nothing.
   */
  private differing(words: string[]): (phrase: string) => number {
    const vectors = new Map<string, Float32Array | undefined>();
    const embed = (text: string) => {
      if (!vectors.has(text)) vectors.set(text, this.table.embed(text));
      return vectors.get(text);
    };
    return (phrase) => {
      const others = phrase.split(" ");
      const mine = words.filter((w) => !others.includes(w));
      const theirs = others.filter((w) => !words.includes(w));
      if (mine.length === words.length || !mine.length || !theirs.length) return 1;
      const a = embed(mine.join(" "));
      const b = embed(theirs.join(" "));
      return a && b ? dot(a, b) : 0;
    };
  }

  /** Learns one lesson. False when there is no search text, no emoji we know, or nothing to undo. */
  learn(lesson: Lesson): boolean {
    const { kind, query, at } = lesson;
    const ids = [...new Set(lesson.emojis.map((e) => this.byEmoji.get(plain(e))).filter((i) => i !== undefined))];
    if (kind === "reset") return this.resetPicks(ids);
    const key = this.keyOf(query);
    if (!key || !ids.length) return false;
    // A pasted emoji only ever finds itself.
    if ((kind === "fix" || kind === "link" || kind === "miss") && this.byEmoji.has(plain(query.trim()))) return false;

    let topic = this.topics.get(key);
    if (kind === "forget" && !ids.some((id) => topic?.emojis.has(id) || (topic?.guesses.get(id)?.strength ?? 0) > 0)) return false;
    if (!topic) {
      topic = { vector: /\p{L}/u.test(key) ? this.table.embed(key) : undefined, emojis: new Map(), guesses: new Map() };
    }
    if (kind !== "forget") this.topics.delete(key); // Added again below, as the newest.
    this.topics.set(key, topic);
    if (kind === "pick") this.pick(key, topic, ids[0], lesson);
    else {
      for (const state of this.lastPick?.key === key ? [topic, this.lastPick.before] : [topic]) {
        if (kind === "miss") this.miss(key, state, ids[0], lesson);
        else teach(kind, state, ids);
      }
    }
    if (!topic.emojis.size && !topic.guesses.size) this.topics.delete(key);
    return true;
  }

  /** Someone who types the name of an emoji finds it, so what they paste later is rarely what they meant. */
  private miss(key: string, topic: State, emoji: number, { place = Infinity, at }: Lesson): void {
    if (topic.emojis.has(emoji) || place <= ROW) return;
    const day = Math.floor(at / DAY);
    const before = topic.guesses.get(emoji);
    const near = place <= NEAR && !this.isName(key);
    if (before && before.day === day && !near) return;
    const strength = Math.min(GUESS.most, (before?.strength ?? 0) + (near ? GUESS.near : GUESS.far));
    topic.guesses.delete(emoji);
    topic.guesses.set(emoji, { strength, day });
  }

  private isName(text: string): boolean {
    this.nameTexts ??= new Set(this.meanings.names.map((n) => tokenize(n).join(" ")));
    return this.nameTexts.has(text);
  }

  private pick(key: string, topic: Topic, emoji: number, { at, guessing = true }: Lesson): void {
    const last = this.lastPick;
    if (last && last.key === key && last.emoji !== emoji && at - last.at < MISCLICK_MS) Object.assign(topic, last.before);
    this.lastPick = { key, at, emoji, before: { emojis: copy(topic.emojis), guesses: copy(topic.guesses) } };
    // Steady use of another emoji slowly wins over what was taught or used before. An emoji that was
    // corrected to as well isn't "another" one: "dead" can keep both 💀 and 😭.
    const corrected = (topic.emojis.get(emoji)?.fix ?? 0) > 0;
    for (const [id, t] of topic.emojis) {
      if (id === emoji) continue;
      if (!corrected) t.fix = Math.max(0, t.fix - PICK_STEP);
      t.links = Math.max(0, t.links - LINK_FADE);
      t.picks = Math.max(0, t.picks - PICK_FADE);
      if (!t.picks && !onPurpose(t)) topic.emojis.delete(id);
    }
    const t = taughtTo(topic.emojis, emoji);
    if (t.fix) t.fix = Math.min(FIX, t.fix + PICK_STEP);
    t.picks = Math.min(MOST, t.picks + 1);

    if (!guessing) return;
    // Pasting a guess is what confirms it. From then on it counts as a link.
    const guess = topic.guesses.get(emoji)?.strength ?? 0;
    if (guess >= GUESS.shown) teach("link", topic, [emoji]);
    else if (guess > 0) topic.guesses.delete(emoji);
    for (const [id, g] of topic.guesses) {
      if (id === emoji) continue;
      g.strength -= GUESS.passed;
      if (g.strength <= 0 && g.strength > -Infinity) topic.guesses.delete(id);
    }
  }

  private resetPicks(ids: number[]): boolean {
    this.lastPick = undefined;
    let changed = false;
    for (const [key, topic] of this.topics) {
      for (const id of ids) {
        const t = topic.emojis.get(id);
        if (!t?.picks) continue;
        changed = true;
        t.picks = 0;
        if (!onPurpose(t)) topic.emojis.delete(id);
      }
      if (!topic.emojis.size && !topic.guesses.size) this.topics.delete(key);
    }
    return changed;
  }

  /** Everything learned so far, the search that was taught last first. */
  learned(): Learned[] {
    const { emojis, names } = this.meanings;
    return [...this.topics].reverse().flatMap(([query, topic]) => {
      const guess = this.guessFor(topic);
      const all = [...topic.emojis].map(([id, t]) => ({ id, how: onPurpose(t) ? "taught" as const : "used" as const }));
      return [...all, ...(guess === undefined ? [] : [{ id: guess, how: "guess" as const }])]
        .map(({ id, how }) => ({ query, emoji: emojis[id], name: names[id], how }));
    });
  }

  /** The emoji that have a lesson for exactly this search. */
  taught(query: string): string[] {
    return [...(this.topics.get(this.keyOf(query))?.emojis.keys() ?? [])].map((i) => this.meanings.emojis[i]);
  }

  /**
   * What a search is remembered by. With letters it is the words, the last one completed when it is
   * a half word ("burno"), so that both spellings share their lessons. Anything else (":(", "100",
   * "<3") stays as typed.
   */
  private keyOf(query: string): string {
    if (!/\p{L}/u.test(query)) return query.trim();
    const text = tokenize(query).join(" ");
    let key = this.keys.get(text);
    if (key === undefined) this.keys.set(text, (key = this.completed(text) ?? text));
    return key;
  }

  /**
   * The one phrase a search is the start of: "burnout" for "burno". Nothing for a word we know, for
   * one that could become several ("conf"), or for one that nothing starts with ("jugaad").
   */
  private completed(text: string): string | undefined {
    if (text.length < HALF_WORD || this.table.has(text.slice(text.lastIndexOf(" ") + 1))) return undefined;
    const longer: string[] = [];
    for (const phrase of this.meanings.texts) {
      if (!phrase.startsWith(text)) continue;
      const end = phrase.indexOf(" ", text.length);
      longer.push(end < 0 ? phrase : phrase.slice(0, end));
    }
    if (!longer.length) return undefined;
    const shortest = longer.reduce((a, b) => (b.length < a.length ? b : a));
    return longer.every((w) => w.startsWith(shortest)) ? shortest : undefined;
  }

  /** Closeness of a vector to every phrase that has one. */
  private compare(vector: Float32Array): Float32Array {
    const { matrix, scales, rows, dim } = this.meanings;
    const out = new Float32Array(rows);
    for (let id = 0, at = 0; id < rows; id++) {
      let s = 0;
      for (let i = 0; i < dim; i++) s += vector[i] * matrix[at++];
      out[id] = s * scales[id];
    }
    return out;
  }
}

function matches() {
  const top = new Map<number, Match>();
  const consider = (emoji: number, phrase: string, s: number, learned?: string) => {
    if (s <= 0) return;
    const t = top.get(emoji);
    if (!t) top.set(emoji, { best: s, rest: 0, phrase, learned });
    else if (s > t.best) Object.assign(t, { best: s, rest: t.best, phrase, learned });
    else if (s > t.rest) t.rest = s;
  };
  return { top, consider };
}

const total = (t: Match) => t.best + SUPPORT * t.rest;
const byScore = (a: { emoji: number; score: number }, b: { emoji: number; score: number }) => b.score - a.score || a.emoji - b.emoji;
const isNegated = (words: string[]) => words.some((w) => NEGATIONS.has(w));

function taughtTo(emojis: Map<number, Taught>, emoji: number): Taught {
  let t = emojis.get(emoji);
  if (!t) {
    t = { fix: 0, links: 0, picks: 0 };
    emojis.set(emoji, t);
  }
  return t;
}

function onPurpose(t: Taught): boolean {
  return t.fix > 0 || t.links > 0;
}

function copy<T>(map: Map<number, T>): Map<number, T> {
  return new Map([...map].map(([id, value]) => [id, { ...value }]));
}

function teach(kind: "fix" | "link" | "forget", { emojis, guesses }: State, ids: number[]): void {
  if (kind === "fix") for (const [id, t] of emojis) if (!ids.includes(id)) t.fix = Math.max(0, t.fix - OLDER);
  ids.forEach((id, i) => {
    if (kind === "forget") guesses.set(id, { strength: -Infinity, day: 0 });
    else guesses.delete(id);
    if (kind === "forget") emojis.delete(id);
    else if (kind === "fix") taughtTo(emojis, id).fix = FIX - i * TICK;
    else taughtTo(emojis, id).links = Math.min(MOST, taughtTo(emojis, id).links + 1);
  });
}

/** The score of a taught emoji on the search it was taught for, given its built-in score. */
function exact(t: Taught, builtIn: number): number {
  const linked = t.links && Math.max(builtIn, LINK_FLOOR) + LINK_STEP * t.links;
  const picked = t.picks && Math.max(builtIn, PICK_FLOOR) + PICK_STEP * t.picks;
  return Math.max(t.fix, linked, picked, builtIn);
}

function carry(t: Taught): number {
  return Math.max(CARRY.fix * (t.fix / FIX), t.links > 0 ? CARRY.link : 0, t.picks > 0 ? CARRY.pick : 0);
}
