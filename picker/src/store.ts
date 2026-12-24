import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, rmdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Lesson } from "../../src/engine.ts";

export interface Draft {
	query: string;
	picked: string[];
	via?: string;
}

/** The user's own data. Kept outside Vicinae's folders, so removing the extension doesn't delete it. */
export class Store {
	private readonly dir: string;

	constructor(dir = join(process.env.XDG_DATA_HOME || join(homedir(), ".local/share"), "lingoji")) {
		this.dir = dir;
	}

	private get log(): string {
		return join(this.dir, "lessons.jsonl");
	}

	private get draftFile(): string {
		return join(this.dir, "draft.json");
	}

	private get pinFile(): string {
		return join(this.dir, "pins.json");
	}

	/** Every readable lesson, oldest first. Damaged lines stay in the file and are left out here. */
	lessons(): Lesson[] {
		if (!existsSync(this.log)) return [];
		return readFileSync(this.log, "utf8").split("\n").flatMap((line) => {
			const lesson = parse(line);
			return isLesson(lesson) ? [lesson] : [];
		});
	}

	/** Synchronous on purpose: the worker ends soon after the window closes. */
	save(lesson: Lesson): void {
		mkdirSync(this.dir, { recursive: true });
		const cut = existsSync(this.log) && !readFileSync(this.log, "utf8").endsWith("\n");
		appendFileSync(this.log, `${cut ? "\n" : ""}${JSON.stringify(lesson)}\n`);
	}

	/** Pinned emoji, in the order they were pinned. */
	pins(): string[] {
		const pins = existsSync(this.pinFile) ? parse(readFileSync(this.pinFile, "utf8")) : [];
		return isStrings(pins) ? pins : [];
	}

	savePins(pins: string[]): void {
		mkdirSync(this.dir, { recursive: true });
		writeFileSync(this.pinFile, JSON.stringify(pins));
	}

	draft(): Draft | undefined {
		if (!existsSync(this.draftFile)) return undefined;
		const draft = parse(readFileSync(this.draftFile, "utf8")) as Draft | undefined;
		return draft && typeof draft.query === "string" && isStrings(draft.picked) && draft.picked.length ? draft : undefined;
	}

	saveDraft(draft: Draft): void {
		if (!draft.picked.length) return this.clearDraft();
		mkdirSync(this.dir, { recursive: true });
		writeFileSync(this.draftFile, JSON.stringify(draft));
	}

	/** Deletes everything lingoji has saved. The folder goes too, unless something else is in it. */
	deleteAll(): void {
		for (const file of [this.log, this.draftFile, this.pinFile]) rmSync(file, { force: true });
		if (existsSync(this.dir) && !readdirSync(this.dir).length) rmdirSync(this.dir);
	}

	clearDraft(): void {
		rmSync(this.draftFile, { force: true });
	}
}

/** The last different emoji used, newest first. Resetting an emoji takes it out until it is used again. */
export function recent(lessons: Lesson[], count: number): string[] {
	const seen = new Set<string>();
	const reset = new Set<string>();
	for (let i = lessons.length - 1; i >= 0 && seen.size < count; i--) {
		const { kind, emojis } = lessons[i];
		if (kind === "reset") for (const emoji of emojis) reset.add(emoji);
		if (kind === "pick") for (const emoji of emojis) if (!reset.has(emoji)) seen.add(emoji);
	}
	return [...seen].slice(0, count);
}

function parse(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

function isStrings(value: unknown): value is string[] {
	return Array.isArray(value) && value.every((x) => typeof x === "string");
}

function isLesson(value: unknown): value is Lesson {
	const l = value as Lesson | undefined;
	return (
		typeof l === "object" && l !== null && ["fix", "link", "miss", "pick", "forget", "reset"].includes(l.kind) &&
		typeof l.query === "string" && isStrings(l.emojis) && typeof l.at === "number"
	);
}
