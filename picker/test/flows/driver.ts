// Uses the built picker the way Vicinae does, in Vicinae's own extension runner, without a window.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { Lesson } from "../../../src/engine.ts";
import { Store } from "../../src/store.ts";

export const RUNNER = join(homedir(), ".local/share/vicinae/extension-manager.js");
/** Long enough for a search and the screen after it. */
const SETTLE_MS = 250;

type Props = Record<string, any>;

async function until(done: () => unknown): Promise<void> {
	for (let waited = 0; !done(); waited += 5) {
		if (waited > 5000) throw new Error(`waited too long for ${done}`);
		await sleep(5);
	}
}
export interface Item {
	node: number;
	emoji: string;
	id: string;
	title: string;
}

/** Starts a runner with its own data folder. `open` launches the picker, as the hotkey would. */
export async function start(build: string, lessons: Omit<Lesson, "at">[] = []) {
	const dir = mkdtempSync(join(tmpdir(), "lingoji-flow-"));
	const data = join(dir, "data", "lingoji");
	mkdirSync(join(dir, "extensions"));
	mkdirSync(data, { recursive: true });
	symlinkSync(build, join(dir, "extensions", "lingoji"));
	writeFileSync(join(data, "lessons.jsonl"), lessons.map((l, at) => `${JSON.stringify({ ...l, at })}\n`).join(""));

	const child = spawn(process.execPath, [RUNNER], {
		env: { ...process.env, XDG_DATA_HOME: join(dir, "data") },
		stdio: ["pipe", "pipe", "ignore"],
	});
	const answers = new Map<number, (result: any) => void>();
	let received = Buffer.alloc(0);
	let sent = 0;
	let onMessage = (_: Props) => {};
	child.stdout.on("data", (chunk: Buffer) => {
		received = Buffer.concat([received, chunk]);
		while (received.length >= 4 && received.length - 4 >= received.readUInt32BE()) {
			const end = 4 + received.readUInt32BE();
			const message = JSON.parse(received.subarray(4, end).toString());
			received = received.subarray(end);
			if (message.id !== undefined) answers.get(message.id)?.(message.result);
			else if (message.method === "Manager/extensionMessage") onMessage(JSON.parse(message.params.payload));
			else if (message.method === "Manager/extensionCrash") throw new Error(message.params.reason);
		}
	});
	const call = (method: string, params: Props) =>
		new Promise<any>((resolve) => {
			const id = ++sent;
			answers.set(id, resolve);
			const body = Buffer.from(JSON.stringify({ jsonrpc: "2.0", id, method, params }));
			const size = Buffer.alloc(4);
			size.writeUInt32BE(body.length);
			child.stdin.write(Buffer.concat([size, body]));
		});

	async function open(preferences: Props = {}) {
		const nodes = new Map<number, Props>();
		const children = new Map<number, number[]>();
		const calls: { method: string; params: Props }[] = [];
		const entrypoint = join(dir, "extensions", "lingoji", "search.js");
		let view = 0;
		let screens = 0;
		let session = "";
		let confirms = true;
		const send = (message: Props) =>
			call("Manager/messageExtension", { session_id: session, payload: JSON.stringify({ jsonrpc: "2.0", ...message }) });
		onMessage = ({ id, method, params }) => {
			if (method === "UI/render") {
				const batch = JSON.parse(Object.values<string>(params)[0]);
				for (const [node, props] of batch.nodes) nodes.set(node, props);
				for (const [node, kids] of batch.children) children.set(node, kids);
				view = batch.views.at(-1).root;
				screens++;
			} else if (method && id !== undefined) {
				calls.push({ method, params });
				const kitty = { id: "1", title: "", active: true, bounds: { x: 0, y: 0, width: 1, height: 1 }, app: { id: "kitty", name: "kitty" } };
				send({ id, result: method === "WindowManagement/getActiveWindow" ? kitty : method === "UI/confirmAlert" ? confirms : true });
			}
		};
		({ session_id: session } = await call("Manager/load", {
			opts: {
				extension_id: "lingoji", extension_name: "lingoji", command_name: "search", owner_or_author_name: "", vicinae_path: dir, entrypoint,
				env: "Production", mode: "View", launch_type: "User", arguments: {}, capabilities: { windowManagement: true }, is_raycast: false,
				preferences: { defaultAction: "paste", adaptiveLearning: true, checkForUpdates: false, skinTone: "none", ...preferences },
			},
		}));
		call("Manager/ready", { session_id: session });
		await until(() => view);
		await sleep(SETTLE_MS);

		const kids = (node: number) => children.get(node) ?? [];
		const under = (node: number): number[] => [node, ...kids(node).flatMap(under)];
		const fire = (handler: string, ...args: unknown[]) => send({ method: "EventCore/handlerActivated", params: { id: handler, args } });
		const select = async (id: string) => {
			await fire(nodes.get(view)!.onSelectionChange, id);
			await sleep(60);
		};
		const ui = {
			calls,
			/** Answers the next questions with yes or no. */
			answer: (yes: boolean) => {
				confirms = yes;
			},
			/** Every section title, with its emoji. */
			sections: () => kids(view).filter((n) => nodes.get(n)!.$t === "grid-section").map((n) => ({
				title: nodes.get(n)!.title as string,
				items: kids(n).map((node): Item => {
					const { id, title } = nodes.get(node)!;
					return { node, id, title, emoji: id.slice(id.lastIndexOf(":") + 1) };
				}),
			})),
			/** The rows of a list screen, by section title. */
			list: () => kids(view).filter((n) => nodes.get(n)!.$t === "list-section" && kids(n).length).map((n) => [nodes.get(n)!.title, ...kids(n).map((k) => nodes.get(k)!.id)] as string[]),
			row: () => ui.sections()[0]?.items.slice(0, 8).map((i) => i.emoji) ?? [],
			footer: () => nodes.get(view)!.navigationTitle as string,
			empty: () => kids(view).map((n) => nodes.get(n)!).find((p) => p.$t === "empty-view")?.title as string | undefined,
			find: (emoji: string) => {
				const item = ui.sections().flatMap((s) => s.items).find((i) => i.emoji === emoji);
				if (!item) throw new Error(`${emoji} isn't on screen`);
				return item;
			},
			/** Types a text and leaves it standing. Vicinae selects the first result, and often doesn't report it. */
			type: async (text: string, stand = SETTLE_MS) => {
				const before = screens;
				await fire(nodes.get(view)!.onSearchTextChange, text);
				if (stand) await until(() => screens > before);
				await sleep(stand);
			},
			select: (emoji: string) => select(ui.find(emoji).id),
			/** Reports a selection as Vicinae would, also one that is no longer on screen. */
			report: select,
			/** The actions of an emoji. The picker only sends them once asked, as Vicinae does near the selection. */
			actions: async (emoji = ui.row()[0]) => ui.actionsOf(ui.find(emoji).node),
			/** What can be pressed on the "Nothing for…" screen. */
			emptyActions: async () => ui.actionsOf(kids(view).find((n) => nodes.get(n)!.$t === "empty-view")!),
			actionsOf: async (node: number) => {
				const deferred = kids(node).map((n) => nodes.get(n)!).find((p) => p.onMount);
				if (deferred && !deferred.mounted) {
					await send({ method: "UI/deferredRequested", params: { mount: [deferred.onMount], release: [] } });
					await until(() => under(node).some((n) => nodes.get(n)!.onAction));
				}
				return under(node).map((n) => nodes.get(n)!).filter((p) => p.onAction).map((p) => ({ title: p.title as string, run: () => fire(p.onAction) }));
			},
			/** Presses an action of an emoji, or of a list row given by its id. */
			press: async (title: string, item?: string) => {
				const row = kids(view).flatMap(kids).find((n) => nodes.get(n)!.$t === "list-item" && nodes.get(n)!.id === item);
				const action = (await (row ? ui.actionsOf(row) : ui.actions(item))).find((a) => a.title.startsWith(title));
				if (!action) throw new Error(`no action "${title}"`);
				await action.run();
				await sleep(SETTLE_MS);
			},
			close: () => call("Manager/unload", { session_id: session }),
		};
		return ui;
	}
	const store = new Store(data);
	/** Where Vicinae keeps files of the extension itself. */
	const support = join(dir, "support", "lingoji");
	/** What was saved since the start. */
	const saved = () => store.lessons().slice(lessons.length).map((l) => [l.kind, l.query, ...l.emojis]);
	const stop = () => {
		child.kill();
		rmSync(dir, { recursive: true });
	};
	return { open, store, support, lessons: saved, saved: () => existsSync(data), stop };
}
