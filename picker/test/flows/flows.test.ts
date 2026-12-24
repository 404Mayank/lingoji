// Needs Vicinae on this machine and the prepared index in assets/. Builds into a scratch folder.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import type { Lesson } from "../../../src/engine.ts";
import { RUNNER, start } from "./driver.ts";

/** Longer than a search has to stand to count as looked at. */
const LOOK_MS = 1100;
const picker = join(import.meta.dirname, "../..");
const skip = !existsSync(RUNNER) || !existsSync(join(picker, "assets/index.table.bin")) ? "needs Vicinae and a built index" : false;

describe("the picker in Vicinae's runner", { skip, concurrency: 4 }, () => {
	const build = mkdtempSync(join(tmpdir(), "lingoji-build-"));
	before(() => {
		execFileSync("npx", ["vici", "build", "-o", build], { cwd: picker, stdio: "ignore" });
	});
	after(() => rmSync(build, { recursive: true }));
	const flow = (name: string, lessons: Omit<Lesson, "at">[], run: (r: Awaited<ReturnType<typeof start>>) => Promise<void>) =>
		test(name, async () => {
			const runner = await start(build, lessons);
			try {
				await run(runner);
			} finally {
				runner.stop();
			}
		});

	flow("a search shows the selected emoji's name, and Enter pastes and saves it", [], async (r) => {
		const ui = await r.open();
		assert.ok(ui.sections().length > 1, "the browse sections are there before typing");
		await ui.type("sob");
		assert.equal(ui.footer(), "loudly crying face");
		assert.deepEqual((await ui.actions()).slice(0, 6).map((a) => a.title), ["Paste to kitty", "Copy", "Copy Name", "Copy Unicode Codepoint", "Reset Ranking", "Pin Emoji"]);
		await ui.press("Paste");
		assert.deepEqual(ui.calls.find((c) => c.method === "Clipboard/paste")?.params.content, { text: "😭" });
		assert.deepEqual(r.lessons(), [["pick", "sob", "😭"]]);
	});

	flow("Enter right after typing takes the first result for the typed text", [], async (r) => {
		const ui = await r.open({ defaultAction: "copy" });
		const [enter] = await ui.actions();
		assert.equal(enter.title, "Copy");
		ui.type("sob", 0);
		await enter.run();
		await new Promise((done) => setTimeout(done, 300));
		assert.deepEqual(r.lessons(), [["pick", "sob", "😭"]]);
	});

	flow("Enter in the middle of a fast word takes the whole word, whatever was reported before", [], async (r) => {
		const ui = await r.open();
		await ui.type("umbrella");
		const old = ui.find(ui.row()[1]).id;
		await Promise.all([ui.type("kis"), ui.report(old)]);
		const [enter] = await ui.actions();
		ui.type("sob", 0);
		await enter.run();
		await new Promise((done) => setTimeout(done, 300));
		assert.deepEqual(r.lessons(), [["pick", "sob", "😭"]]);
	});

	flow("quick ticks and Learn lose nothing, and a search without results unticks nothing", [], async (r) => {
		const ui = await r.open();
		await ui.type("mischief");
		await ui.press("Not Here");
		const [a, b] = ui.row();
		const [tickA, tickB] = [(await ui.actions(a))[0], (await ui.actions(b))[0]];
		await Promise.all([tickA.run(), tickB.run()]);
		await new Promise((done) => setTimeout(done, 300));
		await ui.type("xyzzyq");
		assert.deepEqual([ui.sections().length, ui.empty()], [0, 'Nothing for "xyzzyq"']);
		await ui.type("smirk");
		const actions = await ui.actions("😏");
		await Promise.all([actions[0].run(), actions.find((x) => x.title.startsWith("Learn"))!.run()]);
		await new Promise((done) => setTimeout(done, 300));
		assert.deepEqual(r.lessons(), [["fix", "mischief", a, b, "😏"]]);
	});

	flow("the footer names the word that was taught, and Forget acts on it", [{ kind: "fix", query: "mischief", emojis: ["😏"] }], async (r) => {
		const ui = await r.open();
		await ui.type("feeling mischief");
		assert.equal(ui.footer(), 'smirking face  ·  learned for "mischief"  ·  Ctrl+Shift+X forgets');
		await ui.press("Forget", "😏");
		assert.deepEqual(r.lessons(), [["forget", "mischief", "😏"]]);
		assert.notEqual(ui.row()[0], "😏");
	});

	flow("a missed search makes a guess, and pasting it teaches it", [], async (r) => {
		let ui = await r.open();
		await ui.type("petal", LOOK_MS);
		await ui.type("wilted");
		assert.equal(ui.footer(), 'wilted flower  ·  Ctrl+Enter also teaches "petal"');
		await ui.press("Paste");
		await ui.close();
		ui = await r.open();
		await ui.type("petal");
		assert.match(ui.sections()[0].title, /trying 🥀/);
		assert.equal(ui.row()[7], "🥀");
		await ui.select("🥀");
		assert.equal(ui.footer(), 'wilted flower  ·  guess for "petal"  ·  Ctrl+Shift+X drops it');
		await ui.press("Paste", "🥀");
		await ui.close();
		ui = await r.open();
		await ui.type("petal");
		await ui.select("🥀");
		assert.match(ui.footer(), /learned for "petal"/);
		assert.deepEqual(r.lessons(), [["pick", "wilted", "🥀"], ["miss", "petal", "🥀"], ["pick", "petal", "🥀"]]);
	});

	flow("a change of mind offers and teaches nothing", [], async (r) => {
		let ui = await r.open();
		await ui.type("umbrella", LOOK_MS);
		await ui.type("hug");
		assert.equal(ui.footer(), "smiling face with open hands");
		assert.ok(!(await ui.actions()).some((a) => a.title.includes("Teach")));
		await ui.press("Paste");
		await ui.close();
		ui = await r.open();
		await ui.type("umbrella");
		assert.ok(!ui.sections()[0].title.includes("trying"));
	});

	flow("the footer follows a new search when only the old selection was reported", [], async (r) => {
		const ui = await r.open();
		await ui.type("petal", LOOK_MS);
		// Reported just as the text changes, so the picker still has the old results.
		const old = ui.find(ui.row()[0]).id;
		await Promise.all([ui.type("wilted"), ui.report(old)]);
		assert.equal(ui.footer(), 'wilted flower  ·  Ctrl+Enter also teaches "petal"');
	});

	flow("a selection reported late, from older results, changes nothing", [], async (r) => {
		const ui = await r.open();
		await ui.type("umbrella", 100);
		const old = ui.sections()[0].items[1].id;
		await ui.type("umb", 100);
		await ui.report(old);
		await ui.type("hug");
		await ui.report(old);
		assert.equal(ui.footer(), "smiling face with open hands");
		await ui.press("Paste");
		assert.deepEqual(r.lessons(), [["pick", "hug", "🤗"]]);
	});

	flow("with Adaptive learning off nothing is offered or noted", [], async (r) => {
		const ui = await r.open({ adaptiveLearning: false });
		await ui.type("petal", LOOK_MS);
		await ui.type("wilted");
		assert.equal(ui.footer(), "wilted flower");
		await ui.press("Paste");
		assert.deepEqual(r.lessons(), [["pick", "wilted", "🥀"]]);
	});

	const hurry = () => new Promise((done) => setTimeout(done, 300));

	flow("Enter on a fast word that finds nothing pastes nothing", [{ kind: "pick", query: "yay", emojis: ["🎉"] }], async (r) => {
		const ui = await r.open();
		const [enter] = await ui.actions();
		ui.type("xyzzyq", 0);
		await enter.run();
		await hurry();
		assert.deepEqual(r.lessons(), []);
		assert.ok(!ui.calls.some((c) => c.method === "Clipboard/paste"));
	});

	flow("Enter right after a word that found nothing uses the new one", [], async (r) => {
		const ui = await r.open();
		await ui.type("xyzzyq");
		const [enter] = await ui.emptyActions();
		ui.type("sob", 0);
		await enter.run();
		await hurry();
		assert.deepEqual(r.lessons(), [["pick", "sob", "😭"]]);
	});

	flow("the tick screen asks its question when the search found nothing", [], async (r) => {
		const ui = await r.open();
		await ui.type("xyzzyq");
		await (await ui.emptyActions())[0].run();
		await hurry();
		assert.equal(ui.sections()[0].title, 'Which emoji did you mean by "xyzzyq"?');
		const [a] = ui.row();
		await ui.press("Tick", a);
		assert.match(ui.sections()[0].title, /Picked for "xyzzyq".*Ctrl\+Enter/);
		assert.match(ui.footer(), /Enter unticks {2}· {2}Ctrl\+Enter learns "xyzzyq"$/);
		await ui.close();
		const next = await r.open();
		assert.match(next.sections()[0].title, /still picking for "xyzzyq"/);
	});

	flow("a fast Enter still notes the search that was left", [], async (r) => {
		const ui = await r.open();
		await ui.type("petal", LOOK_MS);
		const [enter] = await ui.actions();
		ui.type("wilted", 0);
		await enter.run();
		await hurry();
		assert.deepEqual(r.lessons(), [["pick", "wilted", "🥀"], ["miss", "petal", "🥀"]]);
	});

	flow("a pasted emoji isn't offered for teaching", [], async (r) => {
		const ui = await r.open();
		await ui.type("😭", LOOK_MS);
		assert.ok(!(await ui.actions()).some((a) => a.title.startsWith("Not Here")));
		await ui.type("hug");
		assert.equal(ui.footer(), "smiling face with open hands");
	});

	flow("everything learned is listed, and can be forgotten there", [
		{ kind: "fix", query: "mischief", emojis: ["😏"] }, { kind: "miss", query: "petal", emojis: ["🥀"], place: 11 }, { kind: "pick", query: "sob", emojis: ["😭"] },
	], async (r) => {
		const ui = await r.open();
		await ui.type("mischief");
		await ui.press("Everything Learned");
		assert.deepEqual(ui.list().map(([, ...rows]) => rows), [["mischief:😏"], ["petal:🥀"], ["sob:😭"]]);
		await ui.press("Forget", "mischief:😏");
		assert.deepEqual(ui.list().map(([, ...rows]) => rows), [["petal:🥀"], ["sob:😭"]]);
		assert.deepEqual(r.lessons(), [["forget", "mischief", "😏"]]);
	});

	flow("everything learned can be deleted at once, after a yes", [{ kind: "fix", query: "mischief", emojis: ["😏"] }, { kind: "pick", query: "sob", emojis: ["😭"] }], async (r) => {
		const ui = await r.open();
		await ui.type("mischief");
		await ui.press("Pin Emoji", "😏");
		ui.answer(false);
		await ui.press("Delete Everything");
		assert.equal(ui.row()[0], "😏");
		assert.equal(r.store.lessons().length, 2);
		ui.answer(true);
		await ui.press("Delete Everything");
		assert.notEqual(ui.row()[0], "😏");
		assert.deepEqual([r.store.lessons(), r.store.pins(), r.saved()], [[], [], false]);
		await ui.close();
		const next = await r.open();
		assert.equal(next.sections()[0].title, "Smileys");
		await next.type("mischief");
		assert.notEqual(next.row()[0], "😏");
	});

	flow("a newer version is offered, unless checking is off", [], async (r) => {
		mkdirSync(r.support, { recursive: true });
		// Checked just now, so that nothing goes online here.
		writeFileSync(join(r.support, "update.json"), JSON.stringify({ checked: Date.now(), latest: "99.0.0" }));
		const offers = async (checkForUpdates: boolean) => {
			const ui = await r.open({ checkForUpdates });
			const found = (await ui.actions()).some((a) => a.title === "Update Available: 99.0.0");
			if (found) {
				await ui.press("Update Available");
				assert.match(JSON.stringify(ui.calls), /github.com\/404Mayank\/lingoji\/releases\/latest/);
			}
			await ui.close();
			return found;
		};
		assert.deepEqual([await offers(true), await offers(false)], [true, false]);
	});

	flow("pins come first, and a reset emoji leaves the recent ones", [{ kind: "pick", query: "cry", emojis: ["😭"] }, { kind: "pick", query: "ha", emojis: ["😂"] }], async (r) => {
		const ui = await r.open();
		assert.deepEqual(ui.row(), ["😂", "😭"]);
		await ui.press("Pin Emoji", "😭");
		assert.deepEqual(ui.sections().slice(0, 2).map((s) => [s.title, ...s.items.map((i) => i.emoji)]), [["Pinned", "😭"], ["Recent", "😂"]]);
		await ui.press("Unpin Emoji", "😭");
		await ui.press("Reset Ranking", "😭");
		assert.deepEqual([ui.row(), r.store.pins()], [["😂"], []]);
	});
});
