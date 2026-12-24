import { Action, ActionPanel, Icon, List, showToast } from "@vicinae/api";
import { useEffect, useState } from "react";
import type { Learned } from "../../src/engine.ts";

const SECTIONS: { how: Learned["how"]; title: string }[] = [
	{ how: "taught", title: "Learned" },
	{ how: "guess", title: "On trial  ·  learned if you paste it, gone if you don't" },
	{ how: "used", title: "Moved up because you used it" },
];

/** Everything the lessons amount to, one row per word and emoji, to look through and remove from. */
export function LearnedList(props: { list: () => Learned[]; onForget: (query: string, emoji: string) => void; onLeave: () => void }) {
	const [learned, setLearned] = useState(props.list);

	useEffect(() => props.onLeave, []);

	const forget = async ({ query, emoji }: Learned) => {
		props.onForget(query, emoji);
		setLearned(props.list());
		await showToast({ title: `Forgot ${emoji} for "${query}"` });
	};

	return (
		<List searchBarPlaceholder="Search your words and emoji" navigationTitle="Enter forgets the selected one">
			{learned.length ? null : (
				<List.EmptyView icon={Icon.Bookmark} title="Nothing learned yet" description="Words you teach, and emoji you use, are listed here." />
			)}
			{SECTIONS.map(({ how, title }) => (
				<List.Section key={how} title={title}>
					{learned.filter((l) => l.how === how).map((l) => (
						<List.Item
							key={`${l.query}:${l.emoji}`}
							id={`${l.query}:${l.emoji}`}
							icon={l.emoji}
							title={l.query}
							subtitle={l.name}
							actions={
								<ActionPanel>
									<Action
										title={`Forget ${l.emoji} for "${l.query}"`}
										icon={Icon.Trash}
										shortcut={{ modifiers: ["ctrl", "shift"], key: "x" }}
										onAction={() => forget(l)}
									/>
								</ActionPanel>
							}
						/>
					))}
				</List.Section>
			))}
		</List>
	);
}
