# lingoji

An emoji search engine that finds emoji by mood, slang and situation, and learns each user's own meanings from their corrections. A standalone TypeScript engine in `src/`, and a Vicinae extension in `picker/` that the user runs on their Linux desktop. No model runs at search time.

**Docs:** [docs/DOCS.md](docs/DOCS.md) — indexes by task, code and doc, plus current state. Open only the sections your task needs.
**Spec:** [docs/search-and-learning.md](docs/search-and-learning.md) — what the search is for and how it learns; read before changing `src/`.

- Ask before starting LLM vocabulary passes, adding a dependency, or changing the user's Vicinae or niri config.
- Settle the architecture before building on it, and don't fit the design to the example searches the user has given.
- Check the licence before copying any code. Vicinae is GPL-3: read it for how it behaves, and write our own.
- Teach example searches through the same lesson path a user's correction takes; never hard-code them.

Runs on Node's built-in TypeScript support, with no build step. Commands run from the repo root: `npm test`, and the scoring in [search-and-learning.md § How to verify](docs/search-and-learning.md#how-to-verify).

Before changing a feature, read what the docs say it's for, how it should behave and what was tried. Build for that intent, and say so if the request conflicts with it.

Keep docs current in the same change as the code, when something they say changes or is worth keeping. Condense a finished feature's working docs into its spec. Load the `project-docs` skill before editing docs. If you don't have it, read `SKILL.md` in [404Mayank/project-docs](https://github.com/404Mayank/project-docs). Tell agents you brief to do the same.
