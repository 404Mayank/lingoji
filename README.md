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

You need Vicinae; lingoji is tested on 0.31.2.

1. Download `lingoji.tar.gz` from the [latest release](https://github.com/404Mayank/lingoji/releases/latest).
2. Unpack it into Vicinae's extensions folder and tell Vicinae about it:

   ```sh
   mkdir -p ~/.local/share/vicinae/extensions
   tar -xzf lingoji.tar.gz -C ~/.local/share/vicinae/extensions
   vicinae 'vicinae://api/extensions/develop/refresh?id=lingoji'
   ```

3. Open Vicinae and run **Search Emoji by Mood**, or give it a key that runs:

   ```sh
   vicinae vicinae://launch/@zyrus/lingoji/search
   ```

**Uninstall:** delete `~/.local/share/vicinae/extensions/lingoji`. What it learned is in `~/.local/share/lingoji`, so delete that too if you don't want to keep it.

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
| Shift+Enter | Copies it |
| Ctrl+N | Not here? Pick the emoji you meant |
| Ctrl+Enter | Pastes, and also teaches the word you gave up on, when the footer offers it |
| Ctrl+Shift+X | Forgets the selected emoji for the word in the footer |
| Ctrl+Shift+L | Lists everything learned |
| Ctrl+K | All actions: pin, reset ranking, copy name, copy codepoint |

**Settings:** what Enter does (paste or copy), Adaptive learning, and skin tone.

## Privacy

lingoji makes no network requests. What it learns is a plain text file, `~/.local/share/lingoji/lessons.jsonl`, with your searches and the emoji you used. Delete it to start over.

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

## Credits

Phrases and names: [Remco28/emoji-picker](https://github.com/Remco28/emoji-picker) and [emojibase](https://github.com/milesj/emojibase), both MIT. Word vectors: [GloVe](https://nlp.stanford.edu/projects/glove/) (PDDL) and [potion-base-32M](https://huggingface.co/minishlab/potion-base-32M) (MIT). Details in [data/LICENSES.txt](data/LICENSES.txt).

## License

[MIT](LICENSE)

## Made with AI

The code was written with Claude. The phrases were generated by Claude Haiku and Gemini, not collected from people, on top of the open emoji list above.

## Disclaimer

lingoji is a personal project, shared publicly in good faith. It's maintained: report problems, wrong matches or offensive phrases as a [GitHub issue](https://github.com/404Mayank/lingoji/issues) and they'll be looked at, though what gets fixed or added is up to the maintainer. It comes as is, without any warranty. You use it at your own risk, and its author isn't responsible for any results or harm that come from it.
