import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Lesson } from "../../src/engine.ts";
import { Attempts } from "../src/attempts.ts";
import { recent, Store } from "../src/store.ts";
import { toned } from "../src/tone.ts";
import { isNewer, Updates } from "../src/update.ts";

const pick = (query: string, emoji: string, at = 0): Lesson => ({ kind: "pick", query, emojis: [emoji], at });
const folder = () => join(mkdtempSync(join(tmpdir(), "lingoji-")), "data");
/** Types each text, leaves it standing that long, and says what was left for the last one. */
const leftFor = (text: string, ...steps: [text: string, ms: number][]) => {
	const a = new Attempts();
	let now = 0;
	for (const [t, ms] of steps) {
		a.type(t, now);
		now += ms;
	}
	return a.left(text);
};

test("lessons come back in order after a restart", () => {
	const dir = folder();
	assert.deepEqual(new Store(dir).lessons(), []);
	new Store(dir).save(pick("sob", "😭", 1));
	new Store(dir).save({ kind: "fix", query: "mischief", emojis: ["😏", "🥴"], via: "smirk", at: 2 });
	assert.deepEqual(new Store(dir).lessons().map((l) => l.query), ["sob", "mischief"]);
});

test("a damaged line is skipped, kept in the file, and doesn't swallow the next lesson", () => {
	const dir = folder();
	const store = new Store(dir);
	store.save(pick("sob", "😭"));
	appendFileSync(join(dir, "lessons.jsonl"), '{"kind":"fix","query":"fre');
	store.save(pick("yay", "🎉"));
	appendFileSync(join(dir, "lessons.jsonl"), '{"kind":"fix","query":"x","emojis":"😏","at":1}\nnull\n');
	assert.deepEqual(store.lessons().map((l) => l.query), ["sob", "yay"]);
	assert.match(readFileSync(join(dir, "lessons.jsonl"), "utf8"), /"query":"fre\n/);
});

test("a draft is kept until it is cleared or emptied", () => {
	const store = new Store(folder());
	assert.equal(store.draft(), undefined);
	store.saveDraft({ query: "mischief", picked: ["😏"], via: "smirk" });
	assert.deepEqual(store.draft(), { query: "mischief", picked: ["😏"], via: "smirk" });
	store.saveDraft({ query: "mischief", picked: [] });
	assert.equal(store.draft(), undefined);
});

test("recent emoji are the different ones used last, newest first", () => {
	const lessons = [pick("a", "😭"), pick("", "🎉"), pick("b", "😭"), { ...pick("c", "🥶"), kind: "fix" as const }];
	assert.deepEqual(recent(lessons, 8), ["😭", "🎉"]);
	assert.deepEqual(recent(lessons, 1), ["😭"]);
});

test("a reset emoji leaves the recent ones until it is used again", () => {
	const reset: Lesson = { kind: "reset", query: "", emojis: ["😭"], at: 1 };
	assert.deepEqual(recent([pick("a", "😭"), pick("b", "🎉"), reset], 8), ["🎉"]);
	assert.deepEqual(recent([pick("a", "😭"), reset, pick("b", "😭")], 8), ["😭"]);
	const store = new Store(folder());
	store.save(reset);
	assert.deepEqual(store.lessons(), [reset]);
});

test("pins are kept in order", () => {
	const store = new Store(folder());
	assert.deepEqual(store.pins(), []);
	store.savePins(["😭", "🎉"]);
	assert.deepEqual(store.pins(), ["😭", "🎉"]);
});

test("a search that was looked at and then replaced was left", () => {
	assert.deepEqual(leftFor("smirk", ["mis", 90], ["mischief", 1500], ["", 100], ["smirk", 0]), ["mischief"]);
	assert.deepEqual(leftFor("smirk", ["mischief", 1500], ["cheeky", 1500], ["smirk", 0]), ["mischief", "cheeky"]);
	assert.deepEqual(leftFor("distracted", ["disappointed", 1500], ["distracted", 0]), ["disappointed"]);
	assert.deepEqual(leftFor("real", ["fr", 1500], ["real", 0]), ["fr"]);
});

test("typing through, going on, going back and respelling don't leave a search", () => {
	assert.deepEqual(leftFor("smirk", ["mischief", 300], ["", 100], ["smirk", 0]), []);
	assert.deepEqual(leftFor("sad cat", ["sad", 1500], ["sad cat", 0]), []);
	assert.deepEqual(leftFor("sad", ["sad cat", 1500], ["sad", 0]), []);
	assert.deepEqual(leftFor("mischief", ["mischeif", 1500], ["mischief", 0]), []);
	assert.deepEqual(leftFor("mad", ["sad", 1500], ["mad", 0]), ["sad"]);
});

test("pauses while typing or deleting a word leave only the whole word", () => {
	assert.deepEqual(leftFor("hug", ["umbr", 1500], ["umbrella", 1500], ["umb", 1500], ["u", 1500], ["", 50], ["hug", 0]), ["umbrella"]);
});

test("the same word in capitals is the same search", () => {
	assert.deepEqual(leftFor("lol", ["LOL", 1500], ["lol", 0]), []);
});

test("a skin tone goes only on emoji that come in one", () => {
	const tone = (emoji: string) => toned(emoji, "1F3FD");
	assert.equal(tone("👍"), "👍🏽");
	assert.equal(tone("☝️"), "☝🏽");
	assert.equal(tone("🧑‍🤝‍🧑"), "🧑🏽‍🤝‍🧑🏽");
	for (const emoji of ["👨‍👩‍👧‍👦", "😭", "🔥"]) assert.equal(tone(emoji), emoji);
	assert.equal(toned("👍", "none"), "👍");
});

test("checks for a new version once a week, and only offers a later one", async (t) => {
	assert.deepEqual([isNewer("0.10.0", "0.9.1"), isNewer("0.1.0", "0.1.0"), isNewer("0.1.0", "0.2.0")], [true, false, false]);
	let tag = "v0.2.0";
	const get = t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({ tag_name: tag })));
	const updates = new Updates(folder(), "0.1.0");
	const day = 24 * 60 * 60 * 1000;
	assert.equal(updates.available(), undefined);
	await updates.check(100 * day);
	assert.equal(updates.available(), "0.2.0");
	await updates.check(106 * day);
	assert.equal(get.mock.callCount(), 1);
	tag = "nonsense";
	await updates.check(108 * day);
	assert.deepEqual([get.mock.callCount(), updates.available()], [2, "0.2.0"]);
	get.mock.mockImplementation(async () => Promise.reject(new Error("offline")));
	await assert.rejects(updates.check(120 * day));
	assert.equal(updates.available(), "0.2.0");
});

test("after teaching, earlier searches are done with", () => {
	const a = new Attempts();
	a.type("mischief", 0);
	a.type("smirk", 1500);
	a.clear();
	assert.deepEqual(a.left("smirk"), []);
});
