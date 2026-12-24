---
license: cc0-1.0
language: [en]
pretty_name: "lingoji: emoji by mood and slang"
size_categories: [100K<n<1M]
tags: [emoji, slang, emotion, synthetic]
---

# lingoji: emoji by mood and slang

About 209,000 links between 1,806 emoji and 53,000 English phrases: moods, slang, situations, looks and jokes, not only official names. It was made for [lingoji](https://github.com/404Mayank/lingoji), an emoji picker that finds emoji by how they feel.

## What's in it

One row per emoji and phrase:

| Column | Meaning |
|:---|:---|
| `emoji` | The emoji |
| `phrase` | A lowercase phrase someone might search it by |
| `passes` | Which generation passes gave it, such as `slang`, `feelings` or `loose-irony` |
| `count` | How many passes gave it |

**Use `count` as confidence.** About 55,000 rows have two or more passes, and those are mostly good. Rows with one pass are hit and miss, above all the `loose-` ones, which were asked for far-fetched ideas.

## How it was made

Everything here is **AI-generated**, by Claude Haiku 5.5 and Gemini on 2026-12-24. Each pass asked a different question about the same emoji. No posts, messages or other personal data went into it.

It was screened by AI for slurs, demeaning stereotypes and sexual content about minors, and what stood out was removed. No person has checked it row by row. It still has swearing, innuendo and dark humour, and it leans towards American internet slang.

## License

[CC0](https://creativecommons.org/publicdomain/zero/1.0/): free to use for anything, no credit needed. If you do mention lingoji or link back, it's appreciated.

## Disclaimer

This is a personal project, shared publicly in good faith. Report wrong or offensive rows as an issue and they'll be looked at. It comes as is, without any warranty. You use it at your own risk, and its author isn't responsible for any results or harm that come from it.
