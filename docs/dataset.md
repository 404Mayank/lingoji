# The dataset and the releases

> Source of truth for what lingoji publishes, where, and under which licence. The dataset is public since 2026-12-25: [ZyrusX/lingoji-emoji-phrases](https://huggingface.co/datasets/ZyrusX/lingoji-emoji-phrases). Changes to it are only uploaded with the user's go-ahead.

## What the dataset is

`data/vocabulary.json`: every phrase our own LLM passes gave an emoji, and which passes gave it. The borrowed stand-in list isn't in that file and stays out.

On 2026-12-25 it held 208,764 emoji–phrase pairs over 1,806 emoji, with 53,143 different phrases. Mood emoji average 337 phrases each. The datasets we found carry names, descriptions or tags; none clearly covers slang and mood ([data-sources.md](./data-sources.md#emoji-vocabulary)).

- **The user's data stays out:** `test/user-examples.json`, `test/rephrasings.json` and every lesson log. The user confirmed this.
- **Confidence** is the number of passes that gave a phrase. In a random sample, phrases with two or more were mostly good (🙅 "nope", 🥇 "ate"); one-pass phrases were hit and miss (🤐 "plead the fifth", but 🙈 "gore"). 55,549 pairs have two or more.
- **Screened on 2026-12-25:** four Haiku agents read every phrase. The user went through what they flagged and had 54 entries removed, from the raw answers too, so a merge doesn't bring them back. They kept ordinary swearing and memes. The borrowed list was not screened, but three of the same phrases are left out of the index (`LEFT_OUT` in `scripts/build_data.py`).
- **Still missing:** a human test set of about 200 searches, each with the emoji the person wanted. Every phrase is AI-written, so this is what would show whether they match real searches.

## What gets published where

Agreed with the user on 2026-12-25, who suggested publishing the dataset first. They see every change before it goes public.

- **The dataset,** on Hugging Face under the user's account, CC0. Credit isn't needed, but appreciated. Only our own passes. `scripts/export_dataset.py` writes it to `build/dataset/`, with [dataset-card.md](./dataset-card.md) as its page.
- **The app download,** on GitHub Releases, MIT, with everyone's licences inside. `scripts/pack_release.sh` writes `build/lingoji.tar.gz` (42 MB). The word table is too big for Git, so a clone can't be built without it.
- Both say that the phrases were made with AI, and carry a disclaimer. The store request should say so too.
- **The Vicinae store** takes extensions by pull request to `vicinaehq/extensions` and builds them from source. Its extension-reviewer rules (read 2026-12-25) refuse copies of built-in features, "such as a generic emoji picker", so a request has to show what is different. Its Nerd Font extension also fetches its index when it runs.

## Releasing a version

1. Raise `version` in `picker/package.json`. Installed pickers compare it with the latest release.
2. Run the tests, commit and push.
3. `scripts/pack_release.sh`, then attach `build/lingoji.tar.gz` to a new release named `v` and the version, such as `v0.2.0`. Its name must stay the same: `install.sh` downloads it by name.
4. Run the install command from the README with `HOME` in a scratch folder and a stand-in `vicinae` on `PATH`. For the first seconds after a release, GitHub answers 404.

After the dataset changes: `scripts/export_dataset.py`, look at it, then `hf upload ZyrusX/lingoji-emoji-phrases build/dataset . --repo-type dataset`.
