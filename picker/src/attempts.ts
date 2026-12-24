/** Text left standing this long was looked at, not just typed through. */
const LOOKED_MS = 1000;

/**
 * Watches the search bar for searches that were looked at and then left for another one without a
 * pick. The user may have missed their emoji there, or only changed their mind.
 */
export class Attempts {
	private readonly tries: string[] = [];
	private text = "";
	private since = 0;

	type(text: string, now = Date.now()): void {
		if (this.text && now - this.since >= LOOKED_MS && !this.tries.includes(this.text)) this.tries.push(this.text);
		this.text = text.trim().toLowerCase();
		this.since = now;
	}

	/**
	 * The searches left for `text`, first one first. Not the ones it only continues, shortens or
	 * respells, nor a pause on the way to a longer one ("umb" before "umbrella").
	 */
	left(typed: string): string[] {
		const text = typed.toLowerCase();
		return this.tries.filter((t) =>
			!t.startsWith(text) && !text.startsWith(t) && !respelled(t, text) && !this.tries.some((longer) => longer !== t && longer.startsWith(t)));
	}

	clear(): void {
		this.tries.length = 0;
		this.text = "";
	}
}

/** Up to two letters added, dropped, changed or swapped, in words long enough for that to be a slip. */
function respelled(a: string, b: string): boolean {
	const most = Math.min(a.length, b.length) >= 6 ? 2 : Math.min(a.length, b.length) >= 4 ? 1 : 0;
	if (Math.abs(a.length - b.length) > most) return false;
	let before: number[] = [];
	let row = Array.from({ length: b.length + 1 }, (_, j) => j);
	for (let i = 1; i <= a.length; i++) {
		const next = [i];
		for (let j = 1; j <= b.length; j++) {
			next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
		}
		[before, row] = [row, next];
	}
	return row[b.length] <= most;
}
