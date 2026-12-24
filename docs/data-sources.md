# Data sources

> Source of truth for which word tables and emoji data were checked, where they are, and what was ruled out. Checked 2026-12-24.

## Word tables

| Table | Slang it knows as whole words | Size and licence | Verdict |
|:---|:---|:---|:---|
| [GloVe Twitter 100d](https://huggingface.co/fse/glove-twitter-100) | All of the user's examples, even "tounge". Not "skibidi" or "goated" | 1.19M words; the first 400,000 are 160 MB; PDDL | Use, for slang |
| [Model2Vec potion-base-32M](https://huggingface.co/minishlab/potion-base-32M) | lmao, sus, slay, petal, burnout. Not smh, sheesh, bruh, rizz | 63,091 tokens × 512, 129 MB; MIT | Use, for emotions |
| [Model2Vec potion-base-8M](https://huggingface.co/minishlab/potion-base-8M) | Almost none | 30 MB; MIT | Dropped for the 32M |
| [TweetNLP fastText](https://arxiv.org/pdf/2206.14774v1) | Unchecked; trained on tweets through 2021 | 300d | Site timed out; worth another try for newer slang |
| [Urban Dictionary fastText](https://aclanthology.org/2020.lrec-1.586) | Unchecked | 300d | Download link returns 404 |

Getting the Twitter table:

- The vectors file is sorted by word frequency, so a byte range fetches only the most common words. Its header is 128 bytes.
- The word list in that repo is a Python pickle. Take the words from [glove-twitter-25](https://huggingface.co/Gensim/glove-twitter-25) instead, a plain text file. The two share one word order, judging by the sensible nearest words.
- A first try at streaming the Zenodo copy ended with an empty file and no error. Check the size after downloading.

## Rebuilding

`python3 scripts/build_data.py` needs numpy and these files in `data/raw/`, which Git ignores along with the built table, except for our own LLM passes:

| File | From |
|:---|:---|
| `glove-twitter-100.top400k.npy` | First 160,000,128 bytes of `glove-twitter-100.model.vectors.npy` in fse/glove-twitter-100 |
| `glove-twitter-25.gz` | Gensim/glove-twitter-25, used for its word list |
| `potion-base-32M.safetensors`, `potion-base-32M.tokenizer.json` | `model.safetensors` and `tokenizer.json` in minishlab/potion-base-32M |
| `remco28-emoji.json`, `remco28-terms.json` | `emoji.json` and `enrich-en.json` in `emoji_picker/data/` of Remco28/emoji-picker |
| `haiku-journal.jsonl`, `agy/` | Our own [LLM passes](./search-and-learning.md#vocabulary), raw |
| `remco28-eval.json` | `eval_queries.json` in its `tests/` |

`data/vocabulary.json`, our own [LLM passes](./search-and-learning.md#vocabulary), is an input too. Keep it in Git: making it again costs a full run.

The script writes the word table, `data/emoji.json` and `test/ordinary-searches.json`. Licences for the borrowed phrases, searches and word tables are in `data/LICENSES.txt`, which goes into every release.

## Emoji vocabulary

| Source | What it gives | Verdict |
|:---|:---|:---|
| [Remco28/emoji-picker](https://github.com/Remco28/emoji-picker) | 1,923 emoji with about 16 LLM-written phrases each, on top of emojibase names and tags; MIT | Stand-in vocabulary. Knows "sus", "wtf", "slay", "cringe". Finds nothing for sheesh or petal |
| [EmojiNet](https://arxiv.org/pdf/1707.04652) | 12,904 emoji senses | From 2017; not used |
| [emoji2vec](https://arxiv.org/abs/1609.08359) | One vector per emoji | Built from official descriptions, not usage; not used |

## Ruled out

- **Vicinae's own custom keywords** (`emojis.json`): they count double, and loading many made loose matches win, such as 👀 for "lol". Its built-in search fails on "sob" because loose matches on names outrank exact keyword matches.
- **A hand-written slang list:** the user wanted meanings to be matched, not listed by hand (2026-12-24).
- **A live embedding model** ([Emji](https://github.com/subpath/Emji), [emojeez](https://github.com/badrex/emojeez)): the user doesn't want one.
- **The Remco28 app itself:** GNOME only.
- **A vector database:** scanning everything is fast enough at this size.
