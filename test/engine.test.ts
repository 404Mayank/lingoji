import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Engine, type EmojiEntry, type Lesson } from "../src/engine.ts";
import { buildMeanings, loadMeanings, saveMeanings } from "../src/meanings.ts";
import { WordTable } from "../src/table.ts";
import { tokenize } from "../src/text.ts";

// Directions: 0 sad, 1 cold, 2 flirty, 3 weird, 4 food
const vectors: Record<string, number[]> = {
  sad: [9, 0, 0, 0, 0], crying: [9, 1, 0, 0, 0], cold: [0, 9, 0, 0, 0], freezing: [0, 9, 1, 0, 0],
  smirk: [0, 0, 9, 0, 0], flirty: [0, 0, 9, 1, 0], weird: [0, 0, 0, 9, 0], alien: [0, 0, 1, 9, 0],
  mischief: [0, 0, 3, 8, 0], pizza: [0, 0, 0, 0, 9], chill: [0, 6, 0, 0, 3], tongue: [1, 1, 1, 1, 1], feeling: [1, 1, 1, 1, 1],
};
const words = Object.keys(vectors).sort();
const table = new WordTable(words, 5, Uint32Array.from(words, (_, i) => i),
  Float32Array.from(words, (w) => (w === "feeling" ? 0.2 : 1)), Int8Array.from(words.flatMap((w) => vectors[w])));
const entries: EmojiEntry[] = [
  { emoji: "😢", name: "crying", phrases: [["sad", 1]] },
  { emoji: "🥶", name: "cold", phrases: [["freezing", 1]] },
  { emoji: "😏", name: "smirk", phrases: [["flirty", 1]] },
  { emoji: "👽", name: "alien", phrases: [["weird", 1]] },
  { emoji: "🍕", name: "pizza", phrases: [] },
  { emoji: "☺️", name: "tongue", phrases: [["pizzazz", 1]] },
  { emoji: "👍", name: "thumbs up", phrases: [] },
];
const engine = (lessons: Lesson[] = [], from = entries) => new Engine(table, buildMeanings(table, from), lessons);
const lesson = (kind: Lesson["kind"]) => (query: string, emojis: string[], at = 0): Lesson => ({ kind, query, emojis, at });
const [fix, link, pick, forget, reset] = (["fix", "link", "pick", "forget", "reset"] as const).map(lesson);
const times = (n: number, make: (i: number) => Lesson) => Array.from({ length: n }, (_, i) => make(i));
const HOUR = 3_600_000;
const row = (e: Engine, q: string) => e.search(q).map((h) => h.emoji);
const first = (e: Engine, q: string) => row(e, q)[0];

test("finds an emoji by a meaning that isn't its name", () => {
  assert.equal(first(engine(), "sad"), "😢");
});

test("a correction brings the emoji to the top, also inside a longer search", () => {
  assert.equal(first(engine(), "mischief"), "👽");
  const e = engine([fix("mischief", ["😏"])]);
  assert.equal(first(e, "mischief"), "😏");
  assert.equal(first(e, "feeling mischief"), "😏");
});

test("a correction leaves other searches for both emoji alone", () => {
  const e = engine([fix("mischief", ["😏"])]);
  assert.equal(first(e, "weird"), "👽");
  assert.equal(first(e, "flirty"), "😏");
  assert.equal(first(e, "pizza"), "🍕");
});

test("ticked emoji come first, in the order they were ticked", () => {
  assert.deepEqual(row(engine([fix("mischief", ["🍕", "😏", "🥶"])]), "mischief").slice(0, 3), ["🍕", "😏", "🥶"]);
  assert.deepEqual(row(engine([fix("mischief", ["🥶", "🍕", "😏"])]), "mischief").slice(0, 3), ["🥶", "🍕", "😏"]);
});

test("the newest correction leads, and the older one stays right behind it", () => {
  const e = engine([fix("chill", ["😏"]), fix("chill", ["🍕"])]);
  assert.deepEqual(row(e, "chill").slice(0, 2), ["🍕", "😏"]);
  e.learn(fix("chill", ["😏"]));
  assert.deepEqual(row(e, "chill").slice(0, 2), ["😏", "🍕"]);
});

test("steady use of another emoji wins over an old correction or an old habit", () => {
  const corrected = engine([fix("chill", ["😏"]), ...times(3, (i) => pick("chill", ["🥶"], i * HOUR))]);
  assert.equal(first(corrected, "chill"), "😏");
  for (const l of times(10, (i) => pick("chill", ["🥶"], (i + 3) * HOUR))) corrected.learn(l);
  assert.equal(first(corrected, "chill"), "🥶");
  const habit = [...times(20, (i) => pick("sad", ["😏"], i * HOUR)), ...times(10, (i) => pick("sad", ["🍕"], (i + 20) * HOUR))];
  assert.equal(first(engine(habit), "sad"), "🍕");
});

test("a link reaches the top without a correction, and never passes one", () => {
  assert.equal(first(engine([link("chill", ["😏"])]), "chill"), "😏");
  const e = engine([fix("chill", ["🍕"]), ...times(30, () => link("chill", ["😏"]))]);
  assert.deepEqual(row(e, "chill").slice(0, 2), ["🍕", "😏"]);
});

test("one ordinary pick teaches less than a link, and a link less than a correction", () => {
  const score = (l: Lesson) => engine([l]).search("weird").find((h) => h.emoji === "🍕")!.score;
  assert.ok(score(pick("weird", ["🍕"])) < score(link("weird", ["🍕"])));
  assert.ok(score(link("weird", ["🍕"])) < score(fix("weird", ["🍕"])));
  assert.equal(first(engine([pick("weird", ["🍕"])]), "weird"), "👽");
});

test("the same search picked again right away replaces a misclick", () => {
  const right = engine([pick("chill", ["🥶"], 60_000)]);
  const corrected = engine([pick("chill", ["🍕"], 0), pick("chill", ["🥶"], 60_000)]);
  assert.deepEqual(corrected.search("chill"), right.search("chill"));
  assert.deepEqual(engine([pick("chill", ["🍕"], 0), pick("chill", ["🥶"], HOUR)]).taught("chill"), ["🍕", "🥶"]);
});

test("forgetting undoes everything taught for that emoji on that search", () => {
  const lessons = [fix("chill", ["😏", "🍕"]), pick("chill", ["😏"], HOUR), fix("sad", ["😏"])];
  const e = engine([...lessons, forget("chill", ["😏"])]);
  assert.deepEqual(e.taught("chill"), ["🍕"]);
  assert.deepEqual(e.taught("sad"), ["😏"]);
  e.learn(forget("chill", ["🍕"]));
  assert.deepEqual(e.search("chill"), engine([fix("sad", ["😏"])]).search("chill"));
});

test("a correction for the start of a word also works for the whole word", () => {
  const e = engine([fix("freez", ["🍕"]), fix("weird", ["😏"])]);
  assert.equal(first(e, "freezing"), "🍕");
  assert.equal(first(e, "cold"), "🥶");
});

test("a half word and its whole word share their lessons, so either can change them", () => {
  const e = engine([fix("freez", ["🍕"])]);
  assert.deepEqual(e.taught("freezing"), ["🍕"]);
  e.learn(fix("freezing", ["😏"]));
  assert.deepEqual(row(e, "freezing").slice(0, 2), ["😏", "🍕"]);
  assert.equal(e.learn(forget("freezing", ["🍕"])), true);
  assert.ok(!row(e, "freezing").includes("🍕"));
  assert.ok(!row(e, "freez").includes("🍕"));
});

test("a start that could become several words, or a word we know, only counts for itself", () => {
  const e = engine([fix("piz", ["😏"]), fix("sad", ["🍕"])], [
    ...entries, { emoji: "🎉", name: "pizazz", phrases: [["sadness", 1]] },
  ]);
  assert.equal(first(e, "piz"), "😏");
  assert.equal(first(e, "pizza"), "🍕");
  assert.equal(first(e, "sadness"), "🎉");
});

test("links give way to steady use of another emoji, sooner than a correction does", () => {
  const picksToPass = (lessons: Lesson[]) => {
    const e = engine(lessons);
    for (let n = 1; n <= 50; n++) {
      e.learn(pick("chill", ["🥶"], n * HOUR));
      if (first(e, "chill") === "🥶") return n;
    }
    return Infinity;
  };
  const corrected = picksToPass([fix("chill", ["😏"])]);
  for (const links of [1, 5, 8]) assert.ok(picksToPass(times(links, () => link("chill", ["😏"]))) <= corrected);
});

test("replacing a misclick leaves what was taught or forgotten in between", () => {
  const forgotten = engine([fix("chill", ["😏"]), pick("chill", ["🍕"], HOUR), forget("chill", ["😏"], HOUR + 1), pick("chill", ["🥶"], HOUR + 2)]);
  assert.deepEqual(forgotten.taught("chill"), ["🥶"]);
  const added = engine([pick("chill", ["🍕"], 0), fix("chill", ["😢"], 1), pick("chill", ["🥶"], 2)]);
  assert.equal(first(added, "chill"), "😢");
  assert.deepEqual(added.taught("chill"), ["😢", "🥶"]);
});

/** Twenty emoji for "chill" in a known order, so that some of them are below the first row. */
const many: EmojiEntry[] = Array.from("🍏🍎🍐🍊🍋🍌🍉🍇🍓🍈🍒🍑🥭🍍🥥🥝🍅🍆🥑🥦", (emoji, i) => ({ emoji, name: `fruit${i}`, phrases: [["chill", 1 - i / 100]] }));
const miss = (query: string, emoji: string, place: number | undefined, at = 0): Lesson => ({ kind: "miss", query, emojis: [emoji], via: "x", place, at });
const DAY = 24 * HOUR;

test("a near miss is tried out at the end of the first row, and never first", () => {
  const e = engine([miss("chill", "🍒", 11)], many);
  const hits = e.search("chill");
  assert.deepEqual([hits[7].emoji, hits[7].guess], ["🍒", true]);
  assert.equal(hits[0].emoji, "🍏");
  assert.equal(hits.filter((h) => h.emoji === "🍒").length, 1);
  assert.deepEqual(e.taught("chill"), []);
});

test("pasting a guess teaches it, and it stays in the first row", () => {
  const e = engine([miss("chill", "🥦", 20), pick("chill", ["🥦"], DAY)], many);
  const hit = e.search("chill").slice(0, 8).find((h) => h.emoji === "🥦");
  assert.deepEqual([hit?.learned, hit?.guess], ["chill", undefined]);
});

test("a guess that is passed over twice is gone", () => {
  const e = engine([miss("chill", "🍒", 11), pick("chill", ["🍏"], DAY)], many);
  assert.ok(e.search("chill").some((h) => h.guess));
  e.learn(pick("chill", ["🍏"], 2 * DAY));
  assert.ok(!e.search("chill").some((h) => h.guess));
});

test("an emoji that has little to do with the search is only tried after a second day", () => {
  const guessed = (...lessons: Lesson[]) => engine(lessons, many).search("chill").find((h) => h.guess)?.emoji;
  assert.equal(guessed(miss("chill", "👍", undefined)), undefined);
  const known = [...many, entries[6]];
  const later = (...lessons: Lesson[]) => engine(lessons, known).search("chill").find((h) => h.guess)?.emoji;
  assert.equal(later(miss("chill", "👍", undefined)), undefined);
  assert.equal(later(miss("chill", "👍", undefined), miss("chill", "👍", undefined, HOUR)), undefined);
  assert.equal(later(miss("chill", "👍", undefined), miss("chill", "👍", undefined, DAY)), "👍");
  assert.equal(later(miss("chill", "👍", undefined), pick("chill", ["🍏"], HOUR), pick("chill", ["🍏"], 4 * HOUR), miss("chill", "👍", undefined, DAY)), undefined);
});

test("leaving the name of an emoji is a change of mind until it happens again", () => {
  const e = engine([miss("pizza", "🥶", 12)]);
  assert.ok(!e.search("pizza").some((h) => h.guess));
  e.learn(miss("pizza", "🥶", 12, DAY));
  assert.ok(e.search("pizza").some((h) => h.guess));
});

test("what was in the first row all along, or already taught, isn't guessed", () => {
  assert.ok(!engine([miss("chill", "🍊", 4)], many).search("chill").some((h) => h.guess));
  assert.ok(!engine([fix("chill", ["🍒"]), miss("chill", "🍒", 11)], many).search("chill").some((h) => h.guess));
});

test("a dropped guess never comes back by itself, and guessing can be turned off", () => {
  const e = engine([miss("chill", "🍒", 11)], many);
  e.guessing = false;
  assert.ok(!e.search("chill").some((h) => h.guess));
  e.guessing = true;
  assert.equal(e.learn(forget("chill", ["🍒"])), true);
  for (let day = 1; day < 5; day++) e.learn(miss("chill", "🍒", 11, day * DAY));
  assert.ok(!e.search("chill").some((h) => h.guess));
  e.learn(fix("chill", ["🍒"], 9 * DAY));
  assert.equal(first(e, "chill"), "🍒");
});

test("links stay in the first row beside a guess, however many are held", () => {
  const e = engine([link("chill", ["🍇"]), link("chill", ["🥦"]), miss("chill", "🍒", 11), miss("chill", "🥥", 15)], many);
  // Weak built-in matches, so that a link's own score isn't what keeps it there.
  const strong = many.map((x) => ({ ...x, phrases: [["chill", 1] as [string, number]] }));
  const crowded = engine([link("chill", ["🥦"]), pick("chill", ["🍏"], 1), miss("chill", "🍒", 11, 2)], strong);
  for (const x of [e, crowded]) {
    const eight = x.search("chill").slice(0, 8);
    assert.ok(eight.some((h) => h.emoji === "🥦"));
    assert.equal(eight[7].guess, true);
    assert.equal(new Set(x.search("chill").map((h) => h.emoji)).size, 20);
  }
});

test("only a place up to 40 is near", () => {
  const guessed = (place: number) => engine([miss("chill", "🍒", place)], many).search("chill").some((h) => h.guess);
  assert.deepEqual([9, 40, 41].map(guessed), [true, true, false]);
});

test("what was in the first row isn't noted, not even for a second day", () => {
  const e = engine([miss("chill", "🍊", 8), miss("chill", "🍊", 8, DAY)], many);
  assert.deepEqual(e.learned(), []);
});

test("replacing a misclick puts the guesses back too", () => {
  const state = (...lessons: Lesson[]) => {
    const e = engine([miss("chill", "🍒", 11), ...lessons], many);
    return [e.learned().map((l) => `${l.emoji} ${l.how}`).sort(), e.search("chill")];
  };
  const other = pick("chill", ["🍎"], DAY + 5_000);
  assert.deepEqual(state(pick("chill", ["🍏"], DAY), other), state(other));
  assert.deepEqual(state(pick("chill", ["🍒"], DAY), other), state(other));
  const once = pick("chill", ["🍐"], HOUR);
  const guess = pick("chill", ["🍒"], DAY + 5_000);
  assert.deepEqual(state(once, pick("chill", ["🍏"], DAY), guess), state(once, guess));
  // Forgotten in between stays forgotten.
  const e = engine([miss("chill", "🍒", 11), pick("chill", ["🍏"], DAY), forget("chill", ["🍒"], DAY + 1), other], many);
  assert.ok(!e.search("chill").some((h) => h.guess));
});

test("a reset ends the misclick window", () => {
  const e = engine([pick("chill", ["🍏"], 0), pick("chill", ["🍎"], HOUR), reset("", ["🍐"], HOUR + 1), pick("chill", ["🍇"], HOUR + 2)], many);
  assert.ok(e.taught("chill").includes("🍎"));
});

test("a pasted emoji can't be taught another one, but its use is kept", () => {
  const e = engine();
  assert.deepEqual([fix, link].map((l) => e.learn(l("😢", ["🍕"]))), [false, false]);
  assert.equal(e.learn(miss("😢", "🍕", undefined)), false);
  assert.equal(e.learn(pick("😢", ["😢"])), true);
});

test("a pick made with Adaptive learning off teaches no guess and wears none down", () => {
  const off = (emoji: string, at: number) => ({ ...pick("chill", [emoji], at), guessing: false });
  const e = engine([miss("chill", "🍒", 11), off("🍒", DAY), off("🍏", 2 * DAY), off("🍏", 3 * DAY)], many);
  assert.ok(!e.learned().some((l) => l.how === "taught"));
  assert.ok(e.learned().some((l) => l.how === "guess"));
});

test("an old correction doesn't weaken links in similar searches", () => {
  const links = times(5, (i) => link("mischief", ["😏"], (30 + i) * HOUR));
  const worn = engine([fix("mischief", ["😏"]), ...times(20, (i) => pick("mischief", ["🍕"], i * HOUR)), ...links]);
  const score = (e: Engine) => e.search("feeling mischief").find((h) => h.emoji === "😏")!.score;
  assert.ok(score(worn) >= score(engine(links)));
});

test("the search taught last is listed first, also when it was taught before", () => {
  const e = engine([fix("sad", ["😏"]), fix("chill", ["🍕"], 1), fix("sad", ["🥶"], 2)]);
  assert.equal(e.learned()[0].query, "sad");
});

test("lists everything learned, and what is forgotten leaves the list", () => {
  const known = [...many, entries[6]];
  const e = engine([
    pick("agree", ["👍"]), fix("chill", ["🍏", "🍎"], 1), miss("chill", "🍒", 11, 2), link("mood", ["🍊"], 3), miss("mood", "🥦", undefined, 4),
  ], known);
  const list = () => e.learned().map((l) => `${l.query} ${l.emoji} ${l.how}`);
  assert.deepEqual(list(), ["mood 🍊 taught", "chill 🍏 taught", "chill 🍎 taught", "chill 🍒 guess", "agree 👍 used"]);
  for (const { query, emoji } of e.learned()) assert.equal(e.learn(forget(query, [emoji], 5)), true);
  assert.deepEqual(list(), []);
});

test("where the built-in meanings put an emoji doesn't change with what was taught", () => {
  const e = engine([fix("chill", ["🍒"])], many);
  assert.equal(e.place("chill", "🍒"), 11);
  assert.equal(e.place("chill", "🦖"), undefined);
  assert.deepEqual([e.knows("chill"), e.knows("qqqq")], [true, false]);
});

test("emoji corrected together don't wear each other down", () => {
  const e = engine([fix("chill", ["😏", "🍕"]), ...times(30, (i) => pick("chill", ["😏"], (i + 1) * HOUR))]);
  assert.deepEqual(row(e, "chill").slice(0, 2), ["😏", "🍕"]);
});

test("a lesson doesn't reach the opposite of its search", () => {
  const e = engine([fix("sad", ["🍕"])]);
  assert.equal(first(e, "feeling sad"), "🍕");
  assert.ok(!row(e, "not sad").slice(0, 1).includes("🍕"));
  assert.equal(first(engine([fix("not sad", ["🍕"])]), "sad"), "😢");
});

test("resetting an emoji undoes its picks everywhere and keeps what was taught", () => {
  const e = engine([fix("chill", ["😏"]), pick("chill", ["😏"], 1), pick("weird", ["😏"], 2), pick("weird", ["🍕"], HOUR)]);
  assert.equal(e.learn(reset("", ["😏"])), true);
  assert.deepEqual([e.taught("chill"), e.taught("weird")], [["😏"], ["🍕"]]);
  assert.equal(e.learn(reset("", ["😏"])), false);
});

test("results say which search they were taught for", () => {
  const e = engine([fix("mischief", ["😏"]), pick("sad", ["🍕"])]);
  const learned = (q: string, emoji: string) => e.search(q).find((h) => h.emoji === emoji)?.learned;
  assert.equal(learned("mischief", "😏"), "mischief");
  assert.equal(learned("feeling mischief", "😏"), "mischief");
  assert.equal(learned("mischief", "👽"), undefined);
  assert.equal(learned("sad", "🍕"), undefined);
});

test("a correction works for a word the table doesn't know, and for an emoticon", () => {
  const e = engine([fix("sheesh", ["🥶"]), fix(":(", ["😢"])]);
  assert.equal(first(e, "sheesh"), "🥶");
  assert.equal(first(e, " :( "), "😢");
});

test("a lesson for a word without a vector also works inside a longer search", () => {
  assert.equal(first(engine([fix("skibidi", ["🥶"])]), "feeling skibidi"), "🥶");
});

test("the same emoji ticked twice keeps its first place", () => {
  assert.deepEqual(row(engine([fix("mischief", ["🍕", "😏", "🍕"])]), "mischief").slice(0, 2), ["🍕", "😏"]);
});

test("says when a lesson can't be learned", () => {
  const e = engine();
  assert.equal(e.learn(forget("sad", ["😢"])), false);
  assert.equal(e.learn(fix("  ", ["😢"])), false);
  assert.equal(e.learn(fix("sad", ["🦖"])), false);
  assert.equal(e.learn(fix("agree", ["👍🏽", "🦖"])), true);
  assert.equal(first(e, "agree"), "👍");
});

test("rebuilding from the saved lessons gives the same results", () => {
  const lessons = [
    fix("mischief", ["😏"]), pick("chill", ["🥶"], 1), pick("chill", ["🍕"], 2), link("sad", ["🥶"]), forget("mischief", ["😏"]),
    fix("chill", ["😢", "😏"]), pick("chill", ["😏"], HOUR), { ...miss("sad", "👍", undefined), at: HOUR }, miss("sad", "👍", undefined, 30 * HOUR),
  ];
  const live = engine();
  for (const l of lessons) live.learn(l);
  const rebuilt = engine(JSON.parse(JSON.stringify(lessons)));
  for (const q of ["mischief", "chill", "sad"]) assert.deepEqual(rebuilt.search(q), live.search(q));
});

test("a phrase more sources agree on ranks first", () => {
  const e = engine([], [
    { emoji: "🍕", name: "pizza", phrases: [["sad", 0.9]] },
    { emoji: "😢", name: "crying", phrases: [["sad", 1]] },
  ]);
  assert.equal(first(e, "sad"), "😢");
});

test("a loose phrase matches when typed, but not by closeness", () => {
  const e = engine([], [
    { emoji: "🧊", name: "pizza", phrases: [], loose: ["sad"] },
    { emoji: "😢", name: "crying", phrases: [] },
  ]);
  assert.ok(row(e, "sad").includes("🧊"));
  assert.ok(!row(e, "crying").includes("🧊"));
});

test("a known phrase beats a match on one of its words", () => {
  const e = engine([], [
    { emoji: "😢", name: "crying", phrases: [] },
    { emoji: "🎉", name: "crying cold", phrases: [] },
  ]);
  assert.equal(first(engine([], [{ emoji: "😢", name: "sad", phrases: [] }, { emoji: "🎉", name: "pizza", phrases: [["sad feeling", 0.9]] }]), "sad feeling"), "🎉");
  assert.equal(first(e, "crying"), "😢");
});

test("sharing a word doesn't make opposites alike", () => {
  const e = engine([], [{ emoji: "🍕", name: "feeling pizza", phrases: [] }, { emoji: "🥶", name: "feeling cold", phrases: [] }]);
  const score = (q: string, emoji: string) => e.search(q).find((h) => h.emoji === emoji)?.score ?? 0;
  assert.ok(score("feeling freezing", "🍕") < 0.6);
  assert.ok(score("feeling freezing", "🥶") > 0.9);
});

test("a word without a vector still counts in a longer search", () => {
  const blank = new WordTable(["cold", "ghosted"], 1, Uint32Array.of(0, 1), Float32Array.of(0.2, 1), Int8Array.of(9, 0));
  const e = new Engine(blank, buildMeanings(blank, [
    { emoji: "🥶", name: "cold", phrases: [] }, { emoji: "👻", name: "ghost", phrases: [["ghosted", 1]] },
  ]));
  assert.equal(first(e, "ghosted cold"), "👻");
  assert.ok(e.search("ghosted cold").find((h) => h.emoji === "🥶")!.score < 0.6);
});

test("matches a word that is still being typed", () => {
  assert.equal(first(engine(), "piz"), "🍕");
});

test("a finished word beats longer words that start the same way", () => {
  const e = engine();
  const score = (q: string, emoji: string) => e.search(q).find((h) => h.emoji === emoji)?.score ?? 0;
  assert.ok(score("pizz", "☺️") > 0.6);
  assert.ok(score("pizza", "☺️") < 0.6);
});

test("a pasted emoji finds itself, whatever its skin tone or variation selector", () => {
  assert.deepEqual(row(engine(), "☺"), ["☺️"]);
  assert.deepEqual(row(engine(), " 👍🏽 "), ["👍"]);
});

test("odd searches return quickly and don't throw", () => {
  const start = performance.now();
  for (const q of ["", " ", "...", "🏽", "привет", "x".repeat(20_000), "a ".repeat(2_000)]) engine().search(q);
  assert.ok(performance.now() - start < 1_000);
});

test("accents don't split words", () => {
  assert.deepEqual(tokenize("Naïve RÉSUMÉ, don’t"), ["naive", "resume", "dont"]);
});

test("marks that make a different word are kept", () => {
  assert.notDeepEqual(tokenize("काम"), tokenize("कम"));
  assert.notDeepEqual(tokenize("ぱぱ"), tokenize("はは"));
  assert.deepEqual(tokenize("❤️ 1️⃣"), ["1"]);
});

test("resolves stretched and misspelled words", () => {
  assert.equal(table.resolve("colddddd"), "cold");
  assert.equal(table.resolve("tonge"), "tongue");
  assert.equal(table.resolve("xq"), undefined);
  const spelled = new WordTable(["chicken", "chikcen", "no", "noo", "xhicken"], 1, Uint32Array.of(1, 4, 0, 2, 3), new Float32Array(5).fill(1),
    Int8Array.of(9, 0, 9, 9, 0));
  assert.equal(spelled.resolve("nooooo"), "no");
  assert.equal(spelled.resolve("chikcen"), "chicken");
  assert.equal(spelled.resolve("xhicken"), "xhicken");
});

test("prepared meanings load back unchanged", () => {
  const base = join(mkdtempSync(join(tmpdir(), "lingoji-")), "m");
  const built = buildMeanings(table, entries);
  saveMeanings(base, built);
  assert.deepEqual(loadMeanings(base), built);
});
