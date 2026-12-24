import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const RELEASES = "https://github.com/404Mayank/lingoji/releases/latest";
const LATEST = "https://api.github.com/repos/404Mayank/lingoji/releases/latest";
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** True when `a` is a later version than `b`: "0.10.0" after "0.9.1". */
export function isNewer(a: string, b: string): boolean {
	const [x, y] = [a, b].map((v) => v.split(".").map(Number));
	for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
	return false;
}

/** Asks GitHub for the latest version, once a week. It only says so: nothing is downloaded. */
export class Updates {
	private readonly file: string;
	private readonly current: string;

	/** `dir` is Vicinae's own folder for the extension, so that uninstalling removes the file. */
	constructor(dir: string, current: string) {
		this.file = join(dir, "update.json");
		this.current = current;
	}

	private saved(): { checked?: number; latest?: string } {
		try {
			return JSON.parse(readFileSync(this.file, "utf8")) ?? {};
		} catch {
			return {};
		}
	}

	/** The newer version that the last check found, if any. */
	available(): string | undefined {
		const { latest } = this.saved();
		return typeof latest === "string" && isNewer(latest, this.current) ? latest : undefined;
	}

	/** Does nothing when the last check was less than a week ago. Without a connection the next opening tries again. */
	async check(now = Date.now()): Promise<void> {
		const { checked = 0, latest } = this.saved();
		if (now - checked < WEEK_MS) return;
		const response = await fetch(LATEST, { signal: AbortSignal.timeout(5000) });
		const tag = response.ok ? ((await response.json()) as { tag_name?: string }).tag_name : undefined;
		const found = tag?.match(/^v?(\d+\.\d+\.\d+)$/)?.[1] ?? latest;
		if (!existsSync(join(this.file, ".."))) mkdirSync(join(this.file, ".."), { recursive: true });
		writeFileSync(this.file, JSON.stringify({ checked: now, latest: found }));
	}
}
