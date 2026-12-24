import {
	Action, ActionPanel, Alert, Clipboard, closeMainWindow, confirmAlert, environment, getFrontmostApplication, getPreferenceValues, Grid, Icon,
	open, openCommandPreferences, PopToRootType, showToast, Toast, useNavigation,
} from "@vicinae/api";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { useEffect, useMemo, useRef, useState } from "react";
import { Engine, type Hit, type Lesson, NEAR, plain, ROW, UNRELATED } from "../../src/engine.ts";
import { loadNames } from "../../src/meanings.ts";
import { Attempts } from "./attempts.ts";
import { LearnedList } from "./learned.tsx";
import { type Draft, recent, Store } from "./store.ts";
import manifest from "../package.json";
import { toned as inTone } from "./tone.ts";
import { RELEASES, Updates } from "./update.ts";

const RESULTS = 40;
const FURTHER_DOWN = 80;
/** Vicinae's runner sends a screen 17 ms after it changed. Loading the engine sooner would hold it back. */
const FIRST_SCREEN_MS = 30;
/** Vicinae holds letters back for 16 ms, but not Enter. */
const LETTERS_LAG_MS = 40;

const store = new Store();
const updates = new Updates(environment.supportPath, manifest.version);
const lessons = store.lessons();
let loaded: Engine | undefined;
function engine(): Engine {
	if (!loaded) {
		loaded = Engine.load(join(environment.assetsPath, "index"), lessons);
		loaded.guessing = getPreferenceValues<Preferences>().adaptiveLearning ?? true;
	}
	return loaded;
}

/** Everything the first screen needs, so that it doesn't wait for the engine. */
const { emojis, names, browse } = loadNames(join(environment.assetsPath, "index.meanings"));
const nameByEmoji = new Map(emojis.map((e, i) => [plain(e), names[i]]));
const nameOf = (emoji: string) => nameByEmoji.get(plain(emoji)) ?? "";
const BROWSE = browse.map((b) => ({ id: b.title, ...b }));

const find = (text: string, limit = RESULTS) => engine().search(text, limit).filter((h) => h.guess || h.score >= UNRELATED);

interface Preferences {
	defaultAction?: "paste" | "copy";
	adaptiveLearning?: boolean;
	skinTone?: string;
	checkForUpdates?: boolean;
}

/** False when it changes nothing in the engine. Picks and resets are saved even then, for "Recent". */
function teach(lesson: Omit<Lesson, "at">): boolean {
	const full = { ...lesson, at: Date.now() };
	const learned = engine().learn(full);
	if (learned || lesson.kind === "pick" || lesson.kind === "reset") {
		store.save(full);
		lessons.push(full);
	}
	return learned;
}

const toned = (emoji: string) => inTone(emoji, getPreferenceValues<Preferences>().skinTone);

/** "U+1F62E U+200D U+1F4A8": every part, since many emoji are made of several. */
function codepoints(emoji: string): string {
	return [...emoji].map((c) => `U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`).join(" ");
}

/** Closing waits 50 ms on Vicinae's side, so the paste has to be sent without waiting for the close. */
async function pasteAndClose(emoji: string): Promise<void> {
	closeMainWindow({ popToRootType: PopToRootType.Immediate, clearRootSearch: true });
	await Clipboard.paste(toned(emoji));
}

async function copyTextAndClose(text: string): Promise<void> {
	await Clipboard.copy(text);
	await closeMainWindow({ popToRootType: PopToRootType.Immediate, clearRootSearch: true });
}

const copyAndClose = (emoji: string) => copyTextAndClose(toned(emoji));

/**
 * Searches the latest text only, when several keystrokes are waiting. Enter can arrive before the
 * grid has caught up, and even before the last letters, so `resolve` waits for those and answers for
 * the text as typed, not for the grid on screen.
 */
function useSearch(results: (text: string) => Hit[], initial: Hit[]) {
	const [shown, setShown] = useState({ text: "", hits: initial });
	const [selected, setSelected] = useState<string>();
	const latest = useRef("");
	const waiting = useRef(false);

	const refresh = () => setShown({ text: latest.current, hits: results(latest.current) });
	return {
		shown,
		selected,
		refresh,
		onSelectionChange: setSelected,
		onSearchTextChange: (text: string) => {
			latest.current = text;
			if (waiting.current) return;
			waiting.current = true;
			setImmediate(() => {
				waiting.current = false;
				setSelected(undefined);
				refresh();
			});
		},
		typed: () => latest.current,
		/**
		 * `first` is the first emoji on screen. Any other one was selected on purpose. Nothing when the
		 * text as typed finds nothing.
		 */
		resolve: async (emoji: string | undefined, first: string | undefined) => {
			await sleep(LETTERS_LAG_MS);
			const text = latest.current;
			const same = text === shown.text || emoji !== first;
			const chosen = same ? emoji : text.trim() ? find(text)[0]?.emoji : undefined;
			return chosen === undefined ? undefined : { text: same ? shown.text : text, emoji: chosen };
		},
	};
}

interface Section {
	id: string;
	title: string;
	emojis: string[];
}

/** Results carry their search in the section id. Vicinae can report a selection when newer results are already up. */
const itemId = (section: Section, emoji: string) => `${section.id}:${emoji}`;
const NOT_HERE = "not-here";
const firstOf = (sections: Section[]) => sections[0]?.emojis[0];
const emojiAt = (sections: Section[], id: string | undefined) =>
	sections.flatMap((s) => s.emojis.filter((emoji) => itemId(s, emoji) === id))[0];
/**
 * The selected emoji, nothing on the "not here" cell. A new search selects its first result, and
 * Vicinae often doesn't report that, so an id that isn't on screen means the first one too.
 */
const selectedIn = (sections: Section[], id: string | undefined) =>
	id === NOT_HERE ? undefined : (emojiAt(sections, id) ?? firstOf(sections));

export default function Search() {
	const { push } = useNavigation();
	/** Another screen is open on top of this one. */
	const [away, setAway] = useState(false);
	const [draft, setDraft] = useState(() => store.draft());
	const [pins, setPins] = useState(() => store.pins());
	const [app, setApp] = useState<string>();
	const attempts = useRef(new Attempts());
	const search = useSearch((text) => (text.trim() ? find(text) : []), []);
	const { text, hits } = search.shown;
	const query = text.trim();
	const nothing = query !== "" && !hits.length;
	const { adaptiveLearning = true, defaultAction = "paste", checkForUpdates = true } = getPreferenceValues<Preferences>();
	const newer = useMemo(() => (checkForUpdates ? updates.available() : undefined), []);
	const leftFor = (text: string) => (text && adaptiveLearning ? attempts.current.left(text).filter((word) => !nameOf(word)) : []);
	const left = leftFor(query);
	/** The search this emoji may have been meant for: one it has something to do with, or a word we don't know. */
	const meantFor = (emoji: string, words = left) => words.find((word) => (engine().place(word, emoji) ?? Infinity) <= NEAR || !engine().knows(word));

	useEffect(() => {
		const timer = setTimeout(engine, FIRST_SCREEN_MS);
		getFrontmostApplication().then((a) => setApp(a.name), () => {});
		// Shown from the next opening on. Failing only means there was no connection.
		if (checkForUpdates) updates.check().catch(() => {});
		return () => clearTimeout(timer);
	}, []);

	const pickFor = (word: string) => {
		setAway(true);
		push(
			<Pick
				query={word}
				draft={draft?.query === word ? draft : undefined}
				onDraft={setDraft}
				onLeave={() => setAway(false)}
				onNext={() => {
					attempts.current.clear();
					search.refresh();
					setAway(false);
				}}
			/>,
		);
	};
	const showLearned = () => {
		setAway(true);
		push(
			<LearnedList
				list={() => engine().learned()}
				onForget={(query, emoji) => teach({ kind: "forget", query, emojis: [emoji] })}
				onLeave={() => {
					search.refresh();
					setAway(false);
				}}
			/>,
		);
	};
	const deleteAll = async () => {
		const sure = await confirmAlert({
			title: "Delete everything lingoji learned?",
			message: "Your words, recent emoji and pins are deleted. This can't be undone.",
			primaryAction: { title: "Delete Everything", style: Alert.ActionStyle.Destructive },
		});
		if (!sure) return;
		store.deleteAll();
		lessons.length = 0;
		loaded = undefined;
		attempts.current.clear();
		setDraft(undefined);
		setPins([]);
		search.refresh();
		await showToast({ title: "Deleted everything lingoji learned" });
	};
	const notHere = (
		<Action
			title="Not Here? Pick It"
			icon={Icon.QuestionMarkCircle}
			shortcut={{ modifiers: ["ctrl"], key: "n" }}
			onAction={() => pickFor(search.typed().trim() || (draft?.query ?? ""))}
		/>
	);

	/** A pasted emoji finds only itself, and can't be taught another one. */
	const canPick = !nameOf(query);

	// Emptied while the other screen is open: Vicinae would otherwise keep the old selection.
	const sections: Section[] = [];
	if (!away && !query) {
		const used = recent(lessons, 2 * ROW + pins.length).filter((e) => !pins.includes(e));
		sections.push({ id: "pinned", title: "Pinned", emojis: pins }, { id: "recent", title: "Recent", emojis: used.slice(0, 2 * ROW) }, ...BROWSE);
	} else if (!away && !nothing) {
		const guess = hits.find((h) => h.guess);
		sections.push({ id: `results ${query}`, title: `${query}  ·  ${guess ? `trying ${guess.emoji}  ·  ` : ""}${canPick ? "not here? Ctrl+N" : nameOf(query)}`, emojis: hits.map((h) => h.emoji) });
	}
	const filled = sections.filter((s) => s.emojis.length);
	if (draft && !query && filled.length) filled[0] = { ...filled[0], title: `${filled[0].title}  ·  still picking for "${draft.query}"? Ctrl+N` };
	const first = firstOf(filled);
	const used = useRef(false);

	/** False when there was nothing to use: the text as typed finds nothing. */
	const use = async (emoji: string | undefined, finish: (emoji: string) => Promise<void>, alsoTeach = false) => {
		const chosen = await search.resolve(emoji, first);
		if (!chosen) return false;
		if (used.current) return true;
		used.current = true;
		const via = chosen.text.trim();
		teach({ kind: "pick", query: via, emojis: [chosen.emoji], ...(!adaptiveLearning && { guessing: false }) });
		if (via) {
			const words = leftFor(via);
			const meant = alsoTeach ? meantFor(chosen.emoji, words) : undefined;
			for (const word of words) {
				if (word === meant) teach({ kind: "link", query: word, emojis: [chosen.emoji], via });
				else teach({ kind: "miss", query: word, emojis: [chosen.emoji], via, place: engine().place(word, chosen.emoji) });
			}
		}
		await finish(chosen.emoji);
		return true;
	};
	const pin = async (emoji: string) => {
		const pinned = pins.includes(emoji);
		const next = pinned ? pins.filter((e) => e !== emoji) : [...pins, emoji];
		store.savePins(next);
		setPins(next);
		await showToast({ title: `${pinned ? "Unpinned" : "Pinned"} ${emoji}` });
	};
	const reset = async (emoji: string) => {
		teach({ kind: "reset", query: "", emojis: [emoji] });
		search.refresh();
		await showToast({ title: `Reset ${emoji}. What you taught it is kept.` });
	};
	const forget = async (emoji: string, word: string) => {
		teach({ kind: "forget", query: word, emojis: [emoji] });
		search.refresh();
		await showToast({ title: `Forgot ${emoji} for "${word}"` });
	};

	const hitFor = new Map(hits.map((h) => [h.emoji, h]));
	const chosen = selectedIn(filled, search.selected);
	const footer = () => {
		if (!chosen) return "Lingoji";
		const name = nameOf(chosen);
		const hit = hitFor.get(chosen);
		const meant = meantFor(chosen);
		if (meant) return `${name}  ·  Ctrl+Enter also teaches "${meant}"`;
		if (hit?.guess) return `${name}  ·  guess for "${query}"  ·  Ctrl+Shift+X drops it`;
		return hit?.learned ? `${name}  ·  learned for "${hit.learned}"  ·  Ctrl+Shift+X forgets` : name;
	};

	const taught = new Set(query && !away ? engine().taught(query) : []);
	const paste = { title: app ? `Paste to ${app}` : "Paste", finish: pasteAndClose };
	const copy = { title: "Copy", finish: copyAndClose };
	const [main, other] = defaultAction === "copy" ? [copy, paste] : [paste, copy];
	const actions = (emoji: string) => {
		const { learned, guess } = hitFor.get(emoji) ?? {};
		const forgettable = learned ?? (guess || taught.has(emoji) ? query : undefined);
		const meant = meantFor(emoji);
		return (
			<ActionPanel>
				<ActionPanel.Section>
					<Action title={main.title} icon={Icon.CopyClipboard} onAction={() => use(emoji, main.finish)} />
					<Action title={other.title} icon={Icon.CopyClipboard} onAction={() => use(emoji, other.finish)} />
					<Action title="Copy Name" icon={Icon.CopyClipboard} onAction={() => copyTextAndClose(nameOf(emoji))} />
					<Action title="Copy Unicode Codepoint" icon={Icon.CopyClipboard} onAction={() => copyTextAndClose(codepoints(toned(emoji)))} />
					<Action title="Reset Ranking" icon={Icon.ArrowCounterClockwise} onAction={() => reset(emoji)} />
					<Action
						title={pins.includes(emoji) ? "Unpin Emoji" : "Pin Emoji"}
						icon={pins.includes(emoji) ? Icon.PinDisabled : Icon.Pin}
						onAction={() => pin(emoji)}
					/>
				</ActionPanel.Section>
				<ActionPanel.Section>
					{meant ? (
						<Action
							title={`${defaultAction === "copy" ? "Copy" : "Paste"} and Teach "${meant}"`}
							icon={Icon.Bookmark}
							shortcut={{ modifiers: ["ctrl"], key: "return" }}
							onAction={() => use(emoji, main.finish, true)}
						/>
					) : null}
					{(query && canPick) || (!query && draft) ? notHere : null}
					{forgettable ? (
						<Action
							title={`Forget ${emoji} for "${forgettable}"`}
							icon={Icon.Trash}
							shortcut={{ modifiers: ["ctrl", "shift"], key: "x" }}
							onAction={() => forget(emoji, forgettable)}
						/>
					) : null}
					<Action title="Everything Learned" icon={Icon.Bookmark} shortcut={{ modifiers: ["ctrl", "shift"], key: "l" }} onAction={showLearned} />
					{newer ? (
						<Action
							title={`Update Available: ${newer}`}
							icon={Icon.Download}
							onAction={async () => {
								await open(RELEASES);
								await closeMainWindow();
							}}
						/>
					) : null}
					<Action title="Settings" icon={Icon.Cog} onAction={openCommandPreferences} />
					<Action title="Delete Everything Learned" icon={Icon.Trash} style={Action.Style.Destructive} onAction={deleteAll} />
					<Action
						title="Open the Built-in Picker"
						icon={Icon.Emoji}
						onAction={() => open(`vicinae://launch/core/search-emojis?fallbackText=${encodeURIComponent(query)}`)}
					/>
				</ActionPanel.Section>
			</ActionPanel>
		);
	};

	// Kept while only the selection moves, so that the footer can follow it without redrawing 200 emoji.
	const grid = useMemo(
		() =>
			filled.map((section) => (
				<Grid.Section key={section.id} title={section.title}>
					{section.emojis.map((emoji) => (
						<Grid.Item
							key={emoji}
							id={itemId(section, emoji)}
							content={{ value: emoji, tooltip: nameOf(emoji) }}
							actions={actions(emoji)}
						/>
					))}
				</Grid.Section>
			)),
		[search.shown, away, draft, pins, app],
	);

	return (
		<Grid
			columns={ROW}
			inset={Grid.Inset.Medium}
			filtering={false}
			searchBarPlaceholder="How does it feel?"
			navigationTitle={footer()}
			onSearchTextChange={(value) => {
				attempts.current.type(value);
				search.onSearchTextChange(value);
			}}
			onSelectionChange={(id) => {
				if (id === NOT_HERE || emojiAt(filled, id)) search.onSelectionChange(id);
			}}
		>
			{nothing && !away ? (
				<Grid.EmptyView
					icon={Icon.QuestionMarkCircle}
					title={`Nothing for "${query}" yet`}
					description="Pick the emoji you meant, and it'll show up next time."
					actions={
						<ActionPanel>
							<Action
								title="Pick the Emoji"
								icon={Icon.CheckCircle}
								// Enter can come before the results for the last letters. Then it means the first of those.
								onAction={async () => {
									if (!(await use(undefined, main.finish)) && search.typed().trim()) pickFor(search.typed().trim());
								}}
							/>
							{notHere}
						</ActionPanel>
					}
				/>
			) : null}
			{grid}
			{query && canPick && !nothing && !away ? (
				<Grid.Section title="Not here? Pick it, and it'll show up next time">
					<Grid.Item id={NOT_HERE} content={Icon.QuestionMarkCircle} actions={<ActionPanel>{notHere}</ActionPanel>} />
				</Grid.Section>
			) : null}
		</Grid>
	);
}

function Pick(props: {
	query: string;
	draft?: Draft;
	onDraft: (draft: Draft | undefined) => void;
	onLeave: () => void;
	onNext: () => void;
}) {
	const { query } = props;
	const { pop } = useNavigation();
	const [picked, setPicked] = useState<string[]>(props.draft?.picked ?? []);
	/** The same as `picked`, but never behind: a second key can arrive before the screen is redrawn. */
	const ticks = useRef(picked);
	const ticking = useRef(Promise.resolve());
	const via = useRef(props.draft?.via);
	const further = useMemo(() => find(query, FURTHER_DOWN).slice(ROW), [query]);
	const search = useSearch((text) => (text.trim() ? find(text) : further), further);
	const { text, hits } = search.shown;
	const nothing = text.trim() !== "" && !hits.length;

	useEffect(() => props.onLeave, []);

	const question = picked.length
		? `Picked for "${query}": ${picked.join(" ")}  ·  Ctrl+Enter to learn`
		: `Which emoji did you mean by "${query}"?`;
	// Without results nothing is listed, not even the picked ones: Enter would untick the first.
	const sections: Section[] = nothing
		? []
		: [
				{ id: `results ${text.trim()}`, title: "", emojis: hits.map((h) => h.emoji) },
				...(text.trim() ? [] : BROWSE),
				{ id: "picked", title: "Picked", emojis: picked },
			].filter((s) => s.emojis.length);
	if (sections.length) sections[0] = { ...sections[0], title: question };
	const first = firstOf(sections);
	const chosen = selectedIn(sections, search.selected);

	const tick = (emoji: string) => {
		const resolved = search.resolve(emoji, first);
		ticking.current = ticking.current.then(async () => {
			const chosen = await resolved;
			if (!chosen) return;
			const { emoji: ticked, text: typed } = chosen;
			ticks.current = ticks.current.includes(ticked) ? ticks.current.filter((e) => e !== ticked) : [...ticks.current, ticked];
			if (typed.trim()) via.current = typed.trim();
			setPicked(ticks.current);
			const draft = { query, picked: ticks.current, via: via.current };
			store.saveDraft(draft);
			props.onDraft(draft.picked.length ? draft : undefined);
		});
	};
	const finished = useRef(false);
	const done = async () => {
		await ticking.current;
		const emojis = ticks.current;
		if (!emojis.length || finished.current) return;
		finished.current = true;
		const learned = teach({ kind: "fix", query, emojis, via: via.current });
		store.clearDraft();
		props.onDraft(undefined);
		props.onNext();
		pop();
		await showToast(
			learned
				? { title: `Got it. "${query}" now brings up ${emojis.join(" ")}` }
				: { title: `Couldn't learn "${query}"`, style: Toast.Style.Failure },
		);
	};

	const grid = useMemo(
		() =>
			sections.map((section) => (
				<Grid.Section key={section.id} title={section.title}>
					{section.emojis.map((emoji) => (
						<Grid.Item
							key={emoji}
							id={itemId(section, emoji)}
							// The blank keeps every row the same height when a tick appears.
							title={picked.includes(emoji) ? "✓ picked" : " "}
							content={{ value: emoji, tooltip: nameOf(emoji) }}
							actions={
								<ActionPanel>
									<ActionPanel.Section>
										<Action
											title={picked.includes(emoji) ? "Untick" : "Tick"}
											icon={Icon.CheckCircle}
											onAction={() => tick(emoji)}
										/>
									</ActionPanel.Section>
									{picked.length ? (
										<ActionPanel.Section>
											<Action
												title={`Learn for "${query}"`}
												icon={Icon.ArrowRight}
												shortcut={{ modifiers: ["ctrl"], key: "return" }}
												onAction={done}
											/>
										</ActionPanel.Section>
									) : null}
								</ActionPanel>
							}
						/>
					))}
				</Grid.Section>
			)),
		[search.shown, picked],
	);

	return (
		<Grid
			columns={ROW}
			inset={Grid.Inset.Medium}
			filtering={false}
			searchBarPlaceholder="Search by name, look or feeling"
			navigationTitle={chosen
				? `${nameOf(chosen)}  ·  Enter ${picked.includes(chosen) ? "unticks" : "ticks"}${picked.length ? `  ·  Ctrl+Enter learns "${query}"` : ""}`
				: question}
			onSearchTextChange={search.onSearchTextChange}
			onSelectionChange={(id) => {
				if (emojiAt(sections, id)) search.onSelectionChange(id);
			}}
		>
			{nothing ? (
				<Grid.EmptyView
					icon={Icon.QuestionMarkCircle}
					title={`Nothing for "${text.trim()}"`}
					description={picked.length ? `Try another word. ${picked.join(" ")} stays picked.` : "Try another word, or what it looks like."}
				/>
			) : null}
			{grid}
		</Grid>
	);
}
