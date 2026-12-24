# Docs — Navigation Hub

> Source of truth for where things are and for current state. Not auto-loaded; the auto-loaded entry file is [AGENTS.md](../AGENTS.md), detail lives in the topic docs.

## Before you start

| Situation | Read first | Why |
|:---|:---|:---|
| Changing search, ranking or learning | [search-and-learning.md](./search-and-learning.md) | The intent, and which parts are agreed or only proposed |
| Working on the picker | [picker.md](./picker.md) | Screens, wording and keys, and what Vicinae can't draw |
| Choosing or replacing data | [data-sources.md](./data-sources.md) | What was checked, what is dead, what was ruled out |

## Current state

- **Works:** search and corrections, with the combined word table and the full [vocabulary](./search-and-learning.md#vocabulary). [Results](./search-and-learning.md#results).
- **On trial:** the [picker](./picker.md), a Vicinae extension, since 2026-12-24 and on Win+. since 2026-12-25. The user's lessons are in `~/.local/share/lingoji/`; never edit or delete them.
- **Not confirmed:** that the pasted emoji arrives. Vicinae's log says it is sent to the right window ([picker.md § How to verify](./picker.md#how-to-verify)). Also how fast the picker feels, and whether "Paste to kitty" names the right app. Ask the user.
- **Next, from the reviews of 2026-12-24** and [issue #1](https://github.com/404Mayank/lingoji/issues/1): the literal emoji first for words like "sausage", the picker's single draft, emoticons next to letters ("oh :(" also answers "oh"), and "año" read as "ano".
- **Open question for the user:** whether Hinglish should work.
- **Deferred by the user:** [merging man/woman variants](./search-and-learning.md#search), worth raising again since they fill whole rows ("on my way"), and [publishing the vocabulary as a dataset](./dataset.md).
- **Name:** `lingoji`, from "lingo + emoji", picked by the user on 2026-12-24, because it is natural to say and fits slang and personal phrasing. Free on npm and PyPI that day, but a [2016 emoji app](https://www.newswire.com/news/a-new-app-offering-culturally-based-emojis-15274236) had the same name; check again before publishing.
- **Repo:** private, `404Mayank/lingoji` on GitHub, since 2026-12-24, with a README since 2026-12-25. Its download link needs a first release. Before making it public, follow [dataset.md § Before publishing](./dataset.md#before-publishing), and ask about `test/user-examples.json` and `test/rephrasings.json`, which are the user's own.
- **Personal examples:** the user had some of theirs taken out of the docs and the Git history on 2026-12-25. Use made-up ones in docs, tests and pictures.
- **Outside this repo:** the Win+. and Win+Shift+. lines in `~/.config/niri/config.kdl`. The user commits that themselves.

## Architecture at a glance

```
query ─► word vectors (shared table) ─► compare with every emoji meaning + the user's own ─► ranked emoji
                                                                          ▲
                                                        rebuilt from the lesson log
```

## Find by task

| You need to… | Read | Code |
|:---|:---|:---|
| Change ranking | search-and-learning.md § Search | `search` in `src/engine.ts` |
| Change what a correction does | search-and-learning.md § Learning | `learn` in `src/engine.ts` |
| Change a screen, key or wording | picker.md § Screens | `picker/src/search.tsx`, tested by `picker/test/flows/` |
| Change when a retyped search teaches something | search-and-learning.md § Adaptive learning | `miss` and `hold` in `src/engine.ts`, `picker/src/attempts.ts` |
| Change what is saved | picker.md § Build | `picker/src/store.ts` |
| Change spelling or typo handling | search-and-learning.md § Word vectors | `resolve` in `src/table.ts` |
| Build or swap a word table | search-and-learning.md § Word vectors, data-sources.md § Word tables | `scripts/build_data.py`, `scripts/build_index.ts`, `src/table.ts`, `src/meanings.ts` |
| Rerun or change the LLM passes | search-and-learning.md § Vocabulary | `scripts/vocabulary-passes.workflow.js`, `scripts/agy_passes.py`, `scripts/merge_passes.py` |
| Score a change | search-and-learning.md § How to verify | `scripts/eval.ts` |
| Try searches and lessons by hand | the comment at the top of the script | `scripts/try.ts` |
| Add an example search | search-and-learning.md § How to verify | `test/user-examples.json` |

## The docs

| Doc | What it is | Authoritative for |
|:---|:---|:---|
| [AGENTS.md](../AGENTS.md) | Auto-loaded entry file | Entry point |
| [DOCS.md](./DOCS.md) | This hub | Discoverability, current state |
| [search-and-learning.md](./search-and-learning.md) | Spec | Intent, search, learning, vocabulary |
| [picker.md](./picker.md) | Spec | The Vicinae extension: screens, keys, saving lessons |
| [dataset-card.md](./dataset-card.md) | The dataset's public page | Itself |
| [dataset.md](./dataset.md) | Plan | Publishing the vocabulary |
| [data-sources.md](./data-sources.md) | Reference | Word tables, vocabulary sources, ruled-out options |
