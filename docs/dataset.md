# Publishing the vocabulary as a dataset

> Source of truth for the plan to publish our emoji vocabulary. Public on Hugging Face since 2026-12-25: [ZyrusX/lingoji-emoji-phrases](https://huggingface.co/datasets/ZyrusX/lingoji-emoji-phrases). Changes to it are only uploaded with the user's go-ahead.

## What it would be

`data/vocabulary.json`: every phrase our own LLM passes gave an emoji, and which passes gave it. The borrowed stand-in list isn't in that file and stays out.

On 2026-12-25 it held 208,764 emoji–phrase pairs over 1,806 emoji, with 53,143 different phrases. Mood emoji average 337 phrases each. The datasets we found carry names, descriptions or tags; none clearly covers slang and mood ([data-sources.md](./data-sources.md#emoji-vocabulary)).

## Rules

- The user's data stays out: `test/user-examples.json`, `test/rephrasings.json` and every lesson log. The user confirmed this.

## What gets published where

Agreed with the user on 2026-12-25, who suggested publishing the dataset first. Nothing goes public before they have seen it.

- **The dataset,** on Hugging Face under the user's account, CC0. Credit isn't needed, but appreciated. Only our own passes. `scripts/export_dataset.py` writes it to `build/dataset/`, with [dataset-card.md](./dataset-card.md) as its page.
- **The app download,** on GitHub Releases, MIT, with everyone's licences inside. `scripts/pack_release.sh` writes `build/lingoji.tar.gz` (42 MB). The word table is too big for Git, so a clone can't be built without it.
- Both say that the phrases were made with AI, and carry a disclaimer. The store request should say so too.
- **The Vicinae store** takes extensions by pull request to `vicinaehq/extensions` and builds them from source. Its extension-reviewer rules (read 2026-12-25) refuse copies of built-in features, "such as a generic emoji picker", so a request has to show what is different. Its Nerd Font extension also fetches its index when it runs.

## Before publishing

1. **Mark confidence.** Give each phrase its number of passes and their angles. In a random sample, phrases with two or more passes were mostly good (🙅 "nope", 🥇 "ate"); one-pass phrases were hit and miss (🤐 "plead the fifth", but 🙈 "gore"). 55,549 pairs have two or more.
2. **Done on 2026-12-25: screen it.** Four Haiku agents read every phrase. The user went through what they flagged and had 54 entries removed, from the raw answers too, so a merge doesn't bring them back. They kept ordinary swearing and memes. The borrowed list was not screened.
3. **Collect a small human test set:** about 200 searches from the user and friends, each with the emoji they wanted. Every phrase is AI-written, so this is what would show whether they match real searches.
4. **Check the name** again ([DOCS.md § Current state](./DOCS.md#current-state)).
