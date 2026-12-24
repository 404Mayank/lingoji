<div align="center">

<img src="assets/icon.png" alt="" width="96">

# lingoji

<br>

**Find emoji by how it feels. It learns your words.**

<br>

</div>

![Searching "awkward silence" in lingoji: a face without a mouth, a grimace, a muted speaker, and a cricket in the second row](assets/search.png)

Emoji are hard to find when you don't know their names. Type `petal` in most pickers and you won't get 🥀, because it's called "wilted flower".

lingoji searches by mood, slang or situation instead, like `awkward silence` or `nailed it`. When it misses, you can show it the emoji you meant, and it remembers.

It's an extension for [Vicinae](https://github.com/vicinaehq/vicinae), the launcher for Linux. Everything runs on your computer: no AI model runs while you search, and nothing you type leaves it.

## Features

- **Search by feeling:** moods, slang, half-finished words and typos, over about 1,900 emoji
- **Teach it your words:** pick the emoji you meant, and that search brings it up from then on
- **Adaptive learning:** when you give up on one word and find the emoji with another, it tries that emoji out for the first word
- **See what it learned:** the footer says which word an emoji was learned for, and one list shows everything learned, to look through and remove from
- **The basics:** recent and pinned emoji, skin tones, copying the name or codepoint, and Enter to paste or copy

## Install

You need [Vicinae](https://docs.vicinae.com); lingoji is tested on 0.31.2.

```sh
curl -fsSL https://raw.githubusercontent.com/404Mayank/lingoji/main/install.sh | sh
```

Then open Vicinae and run **Search Emoji by Mood**. To open it with a key, bind one to `vicinae vicinae://launch/@zyrus/lingoji/search`.

**Update:** run the same command again. lingoji tells you in its actions when there's a new version. What it learned is kept.

**By hand:** unpack `lingoji.tar.gz` from the [latest release](https://github.com/404Mayank/lingoji/releases/latest) into `~/.local/share/vicinae/extensions`, creating the folder if needed and deleting an older `lingoji` in it first. Then restart Vicinae.

**Uninstall:** remove it like any other extension, from its actions in Vicinae. Vicinae warns that all its data will be lost, but the words it learned are kept. To delete those too, first open lingoji, press `Ctrl+B` for its actions and choose **Delete Everything Learned**, under Settings.

Or do both with a script, which asks about the words:

```sh
curl -fsSL https://raw.githubusercontent.com/404Mayank/lingoji/main/uninstall.sh | sh
```

To skip the question, end it with `| sh -s -- --keep-words` or `| sh -s -- --all`.

## How it learns

**You teach it.** Press `Ctrl+N` when the emoji isn't there, tick the ones you meant, and press `Ctrl+Enter`. They come first for that search.

**It notices.** Say you look at `plotting`, don't find what you want, and paste 😏 from `smirk`. Next time you type `plotting`, 😏 is on trial at the end of the first row. Paste it there and it's learned. Keep picking others and it goes away.

![Searching "plotting": the title says it is trying the smirking face, which is last in the first row](assets/guess.png)

**You use it.** Each paste moves an emoji up a little for that search.

`Ctrl+Shift+L` lists everything it has learned, and Enter forgets the selected one.

![The list of everything learned, in three groups: learned, on trial, and moved up by use](assets/learned.png)

## Keys

| Key | What it does |
|:---|:---|
| Enter | Pastes the selected emoji, the first one unless you move |
| Shift+Enter | Copies it. The setting swaps the two |
| Ctrl+N | Not here? Pick the emoji you meant |
| Ctrl+Enter | Pastes, and also teaches the word you gave up on, when the footer offers it |
| Ctrl+Shift+X | Forgets the selected emoji for the word in the footer |
| Ctrl+Shift+L | Lists everything learned |
| Ctrl+B | All actions: pin, reset ranking, copy name or codepoint, settings (Vicinae's own key for actions, if you changed it) |

**Settings:** what Enter does (paste or copy), Adaptive learning, skin tone, and checking for updates.

## Privacy

Nothing you type is ever sent anywhere. Once a week lingoji asks GitHub for the latest version number, and shows **Update Available** in its actions when there is one. You can turn that off in the settings, and then it never goes online.

What it learns is a plain text file, `~/.local/share/lingoji/lessons.jsonl`, with your searches and the emoji you used. **Delete Everything Learned** in its actions starts over.

## How it works

Every emoji has many short phrases, written ahead of time by language models and an open emoji list. Your search and those phrases are compared as word vectors from two stored tables, one of them good at slang. Your own lessons are a layer on top, so the shared data never changes and every lesson can be undone. [The design](docs/search-and-learning.md) has the details.

## Development

The search engine in `src/` doesn't depend on Vicinae; the extension is in `picker/`. The word table is too big for Git, so [rebuild it first](docs/data-sources.md#rebuilding). Then:

```sh
npm test                              # the engine
cd picker && npm ci && npm test       # the picker
npm run test:flows                    # the picker in Vicinae's runner, without a window
npm run build                         # builds and installs it
```

[docs/DOCS.md](docs/DOCS.md) says where everything is.

## Contributing

Ideas and pull requests are welcome, as long as they fit the maintainer's vision for lingoji. For anything bigger than a small fix, [open an issue](https://github.com/404Mayank/lingoji/issues) first, so nobody does work that won't be merged.

## Credits

- **Emoji phrases:** our own [dataset](https://huggingface.co/datasets/ZyrusX/lingoji-emoji-phrases) (CC0), generated with Claude Haiku and Gemini, plus names and phrases from [Remco28/emoji-picker](https://github.com/Remco28/emoji-picker) and [emojibase](https://github.com/milesj/emojibase) (MIT)
- **Word vectors:** [GloVe](https://nlp.stanford.edu/projects/glove/) (public domain) and [potion-base-32M](https://huggingface.co/minishlab/potion-base-32M) (MIT)
- **Code:** written with Claude

## License and disclaimer

[MIT](LICENSE). The licenses of the sources above are in [data/LICENSES.txt](data/LICENSES.txt).

lingoji is a personal project, shared in good faith. If something is broken, wrong or offensive, [open an issue](https://github.com/404Mayank/lingoji/issues) and it'll be looked at, though what gets changed is up to the maintainer. It comes without any warranty: you use it at your own risk, and the author isn't responsible for what comes of it.
