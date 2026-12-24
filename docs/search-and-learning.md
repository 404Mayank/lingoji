# Search and learning

> Source of truth for what the emoji search is for, how it ranks, how it learns, and how the picker should feel.

## Intent

The user, 2026-12-24, on how they search:

> "I use the current emotion or the objective to search for the emoji, not what the emoji is."

A search is a feeling or a situation. Other pickers, Gboard's included, make people work around that by remembering what an emoji is called. That is the failure this project removes.

- It becomes personal, more so the longer someone uses it.
- Objects carry moods too. 🥀 is rarely about flowers: it stands in for 💔, for disappointment or burnout, often ironically. Typing "petal" or "heartbreak" should bring it up.
- The user's examples test the design; they don't define it. They turned down a plan that was built around them (2026-12-24).

## Status of the decisions

| Decision | Who |
|:---|:---|
| Compare searches and emoji as vectors, and learn when a search fails | User |
| Teaching by retyping (Adaptive learning) counts for less than a correction, and can be switched off | User, 2026-12-24 |
| Retyping makes a guess on trial, not a lesson, and pasting the guess teaches it | Designed by a fresh Opus agent at the user's request, 2026-12-25, after the first version took every retyped search literally. The agent in charge recommended it and built it when the user said to continue. On trial |
| No live embedding model, but a stored search that is corrected when it fails | User |
| A correction adds the search as a new meaning and doesn't move word vectors, after moving measured worse | User, 2026-12-24, replacing their first idea |
| Several LLM passes to write vocabulary, 3 to 4 at least, with many Haiku agents | User |
| A second set of passes on Gemini through Antigravity, with longer word lists and more angles | User |
| Example searches are taught the way a user would teach them, by picking | User |
| Picker wording and the separate tick-and-learn search | User |
| Several meanings per emoji, a separate personal layer, the lesson log, a recheck after each correction | Agent's proposal; the user refined the picker in reply and didn't object |
| Standalone engine before any Vicinae work | Agent's proposal; same |
| Two word tables combined | Agent's proposal, accepted by the user on 2026-12-24 |

## Word vectors

Each word has a stored vector. A search is the weighted average of its words, so nothing has to run a model.

`scripts/build_data.py` joins two tables into one, because each fails where the other works (nearest emoji-vocabulary words, 2026-12-24):

| Word | GloVe Twitter, 100d | Model2Vec potion-base-32M |
|:---|:---|:---|
| smh, bruh, sheesh | lmao, dude, jeez | split into fragments, unusable |
| heartbreak | heartache, betrayal | heartbroken, breakup, crying |
| burnout | dojo, glitch | exhausted, stressed, drained |
| sob, sus, slay | wrong | wrong |

- "sus" fails in the Twitter table because Spanish "sus" dominates it (agent's inference from its neighbours).
- Words that both tables get wrong depend on the vocabulary and on corrections.
- **About 16% of the vocabulary's words have no vector,** real slang ("ghosted") and the LLMs' own misspellings ("exhuasted") alike. Such a word still counts: closeness is scaled down by the share of the search that has a vector (`coverage`), and a phrase without a vector matches inside a longer search. Before that, "ghosted me" was read as "me".
- A Model2Vec vector pieced together from fragments counts for less (`FRAGMENT_TRUST`), and not at all when the Twitter table lacks the word. Such words, "skibidi" for one, match only as typed.
- Common words such as "the" weigh little in a search, distinctive ones weigh most.
- Unknown words fall back to collapsed letters ("yayyyy"), then to the most common word one edit away. A vocabulary word without a vector only gives way to a plain slip (a letter left out, doubled or swapped), so that slang isn't "corrected".

## Search

- **Each emoji has many meanings**, one vector per phrase, and its best one counts. 💀 is both death and laughing too hard; one averaged vector would match neither.
- A small bonus goes to an emoji whose second-best meaning also matches. Ties keep the standard emoji order.
- While the last word is still being typed, it also matches as a prefix. If the search is already a phrase itself, longer words count for less, so "sob" doesn't bring up "soba".
- Every distinct phrase is compared on each search, once, however many emoji share it: about 20 to 30 ms per search on 2026-12-24. A vector database isn't needed. `scripts/build_index.ts` lays everything out beforehand, so loading takes about 0.2 s and not 0.9.
- **A phrase typed in full beats a match on part of it:** when the search is a known phrase of several words, closeness to other phrases counts a little less (`NOT_WHOLE`). "crushed it" opens with 🏅 and no longer with 💔.
- **Shared words don't make opposites alike:** when a phrase and the search share some words, the words they don't share have to be close too. "can't stop laughing" had put 😂 second for "can't stop crying".
- **A loose phrase matches only when typed,** never by closeness. A phrase is loose when a single far-fetched pass gave it and nothing else did.
- **Later, on the user's word (2026-12-24):** the agent's proposal to show man and woman variants as one emoji. Today they crowd the first row: "disappointment" shows 🤦 🤦‍♂️ 🤦‍♀️ side by side.
- A pasted emoji finds itself. A search without letters, such as ":(", is taken as typed, so it can be taught.

## Learning

A lesson **adds a meaning** to an emoji: the search itself, as its own vector. That search works from then on, similar searches land near it, and the emoji's other meanings stay as they were. The kinds, strongest first:

| Lesson | Saved when | On that search |
|:---|:---|:---|
| `fix` | The user ticks emoji for a failed search | They come first, in the order they were ticked. A newer fix goes before an older one |
| `link` | The user leaves a search for another one, and teaches it with Ctrl+Enter. Pasting a guess counts as one too | Always in the first row, first about three times in four. Repeats add up, but never pass a fresh `fix` |
| `pick` | An emoji is pasted or copied | A small step up. Repeats add up |
| `miss` | An emoji is pasted after that search was left for another one | Nothing by itself; it can make a [guess](#adaptive-learning) |
| `forget` | The user asks for it | Removes everything taught for that emoji on that search, and it is never guessed there again |
| `reset` | The user resets an emoji's ranking | Removes its picks on every search. Fixes and links stay |

What a change must keep true:

- The shared table is never edited. Lessons form a personal layer.
- The lesson log is the only thing saved. Everything learned is rebuilt from it, so a lesson can be undone and a word table swapped.
- **The user can change their mind.** Steady picks of another emoji pass an old habit in about 6, links in 3 to 11 and an old `fix` in about 12. Emoji corrected together don't wear each other down. Every kind has to fade: links didn't at first, and five of them beat any number of picks.
- **A lesson wins outright only for the search it was taught.** For another one it counts at most a little less than an emoji's exact name (`CARRY_MAX`), or a little more when the other search contains the taught one. Otherwise teaching "mischief" would take over "chaos".
- **A lesson never reaches the opposite of its search:** "happy" says nothing about "not happy" (`NEGATIONS`).
- **A half word and its whole word are one search,** so "burno" answers for "burnout" and either can change or forget the lesson. A half word is a text that isn't in the word table at all and can only become one word. "conf" could become several, "make" is a word, and nothing starts with "jugaad": their lessons stay on what was typed. The first rule asked only whether some phrase starts with it, which took 915 of the 12,757 most common words for half words.
- One pick moves an emoji a few places. The same search with another emoji within two minutes replaces the first pick, as a misclick. Only that pick: what was taught or forgotten in between stays, and guesses go back to what they were.

`CARRY` sets how far lessons reach. From about 1.5 a fix leaks into unrelated searches.

### Adaptive learning

The first version learned from any retyped search. The user typed one thing, changed their mind, searched for something unrelated, and it learned that. The user found that too literal (2026-12-25).

One retyped search can't prove what was meant, so it only makes a **guess**, and the next search for that word tests it:

1. **A search was left** when it stood for a second and another one followed without a paste. Going on typing, shortening, respelling and pauses inside a word don't count (`picker/src/attempts.ts`). Moving the selection isn't used as a sign: Vicinae reports it late, so fast typing looked like browsing, and deleting "umbrella" left "umb", "um" and "u" as searches of their own (2026-12-25).
2. **The paste that follows is a near miss** when the built-in meanings alone put that emoji between the first row and place `NEAR` (40) for the search that was left. One near miss makes a guess. Anything else needs a second day, and so does a search that is an emoji's own name, because someone who types "umbrella" finds ☂️.
3. **A guess takes the last place of the first row,** for exactly that search, one at a time. It never becomes what Enter pastes, unless the search shows nothing else, and it doesn't reach other searches. A guess and what a link taught are held in the row together.
4. **Pasting it teaches it,** as a `link`. Each paste of another emoji there wears it down, and the second one removes it. Closing without a paste says nothing. A paste made with Adaptive learning off is saved with `guessing: false`, and neither teaches nor wears down a guess.

**After several searches in a row,** each one that was left is judged by itself against the emoji pasted at the end, so any number of them can get a guess. Ctrl+Enter teaches only the first that fits; the others are still judged. Closing the picker forgets them all.

Why `NEAR` is 40: of the 18 emoji the user meant that weren't in the first row, 11 were at places 9 to 40, against 7% of emoji from unrelated searches. From 41 to 80 it is 3 of 18, too few to say, and past 80 the two can't be told apart. For "umbrella", 🤗 is at place 499. Eighteen emoji are few, so check it against the user's log once it has grown: how many guesses get pasted?

**Where it still goes wrong:** changing one's mind between related feelings ("happy", then "sad") can look like a miss and costs a wrong guess for two searches. Slang with a strong literal meaning waits for a second day, unless the user teaches it with Ctrl+N.

The same agent criticised normal learning. Checked against the engine on 2026-12-25:

- **Right, and fixed:** emoji corrected together wore each other down, "not happy" inherited "happy", and Forget did nothing for a lesson that came from another search.
- **Didn't show:** first place flipping between two emoji used in turn, and favourites spreading everywhere (😭 pasted from 42 searches went from 4 to 9 of 315 other first rows).
- **Not adopted:** ordering a taught search by counts of the last ten pastes and not by scores. It would be simpler to explain; weigh it again if the scores ever behave oddly on real use.

### Tried and dropped

Scored after teaching all 20 examples, before `CARRY_MAX` was added:

- **Moving the search's word vectors** toward the chosen emoji: rewordings 79%, against 84% without it.
- **Also saving a half-and-half blend** of the search and the emoji's closest existing meaning: no gain at a safe strength (84% either way). At full strength it gave 87% but changed nearly twice as many ordinary results (0.12 of 8 emoji per row, against 0.07). The blend sits between two points that both already match, so it has little left to catch.

## Vocabulary

Phrases come from the stand-in list ([data-sources.md](./data-sources.md#emoji-vocabulary)) and from two sets of our own LLM passes. A phrase counts for more the more sources give it (`ONE_SOURCE` and `FULL_AGREEMENT` in `scripts/build_data.py`).

What every prompt must keep: **none of the user's examples,** nor anything they said about an emoji. Otherwise the examples stop being a test. The passes so far bend this: the "vibe" and "irony" questions ask for "ironic" and "melodramatic" use, words the user had used about 🥀. 🥀 still didn't get their meanings from it.

### Haiku passes

They ran once, on 2026-12-24, with 128 Haiku 5.5 agents, 10 at a time. Each pass asks its own question, since repeating one prompt mostly repeats its words:

1. **Feelings:** what are you feeling or reacting to when you send this?
2. **Slang:** which slang and phrases go with it?
3. **Vibe:** what does it stand for beyond the picture, ironic and melodramatic use included?
4. **Reverse:** given a mood or situation, which emoji fit?

517 mood emoji (faces, hands, hearts, symbolic objects) got the first three. The other 1,286 got one plain pass. The reverse pass could pick any emoji. Man, woman and direction variants take their parent's phrases.

To run them again: `scripts/make_batches.py`, then `scripts/vocabulary-passes.workflow.js` in Claude Code's Workflow tool, then `scripts/merge_passes.py` on the run's journal (kept as `data/raw/haiku-journal.jsonl`), then `scripts/build_data.py`. Costs about 3.9 million Haiku tokens and 5 minutes, so ask first.

Lines are numbered from 1 and each answer repeats its emoji. In a trial with other numbering, one agent of three renumbered its list, which would have put its phrases on the wrong emoji.

### Gemini passes

They ran on 2026-12-24 with Gemini Helium on medium thinking. The user judged the first plan too small, so these ask for 40 to 60 phrases per mood emoji, far-fetched ones included, from ten angles: slang, free association, feelings, single words, irony, situations, looks, flirting and attitude, culture, mix-ups. A reverse pass matched emoji to the searches Haiku had written, and the literal emoji, flags left out, got one plain pass of 20 to 30 phrases.

`scripts/agy_passes.py` runs them, best angles first, 10 jobs at a time. It checks the quota after each wave and stops early when it runs low, as the user asked. Finished jobs are kept in `data/raw/agy/`. The 156 jobs took 77 points of the five-hour limit and 19 of the weekly one, so ask first. Then `scripts/merge_passes.py data/raw/haiku-journal.jsonl data/raw/agy` and `scripts/build_data.py`.

- Ask for plain lines, not enforced JSON: Gemini wrote good lists as text and left the JSON empty.
- Nine emoji got no answers and rely on the other sources, four of them too new to be drawn anyway (`NEWEST` in `scripts/build_data.py` leaves those out).

## Picker

The screens, wording and keys are in [picker.md](./picker.md). What is typed on its second screen is saved with the lesson as `via`, because it shows which meaning of the emoji was intended.

## How to verify

`test/user-examples.json` holds the user's own searches from 2026-12-24. Where they weren't specific, the file follows these readings (agent's):

- "yay" is for celebrating: 🎉 🥳 🎊.
- 🥴 for "weird" was added later by the user, after the results below were measured.
- "smh" brings up the head shake: 🙂‍↔️ first, because smh is "shaking my head", then 🙂‍↕️.

Build the data first ([data-sources.md § Rebuilding](./data-sources.md#rebuilding)), then:

- `npm test`: the engine's rules, on a tiny made-up table.
- `node scripts/eval.ts reviews`: 278 searches that two Antigravity reviewers wrote for seven kinds of people before seeing any result (`test/review-searches.json`), each with the emoji they'd accept. Add `list` to see every row. Use it to judge ranking changes: nothing was tuned on it except `NOT_WHOLE` and the shared-words rule.
- `node scripts/eval.ts cold`: every example before any teaching, with its first row.
- `node scripts/eval.ts taught 8`: teaches 8 random halves of the examples as corrections (add `0 link` to teach by links), then scores the taught half, its rephrasings (`test/rephrasings.json`), the untaught half, and ordinary searches (`test/ordinary-searches.json`). To save time, split it: `taught 4 0` and `taught 4 4` side by side.
- `node scripts/eval.ts leak`: how much teaching disturbs ordinary searches.

For the user's examples, a score is the share of wanted emoji in the first row of 8. An ordinary search accepts any of several emoji, so it counts as found when one of them is in the row. "First" is stricter: a wanted emoji has to open the row.

### Results

2026-12-25, 20 examples, average of 8 random halves. One example is worth 5 points, so small differences mean little.

| Searches | Before | After corrections | After links |
|:---|:---|:---|:---|
| Taught | 62% | 100% | 100% |
| Taught, first | 34% | 100% | 82% |
| Rephrasings of the taught ones | 60% | 87% | 73% |
| Untaught examples | 69% | 69% | 69% |
| Ordinary, found | 100% | 100% | 100% |
| Ordinary, first | 82% | 80% | 82% |

The reviewers' searches, before any teaching: 81% have a wanted emoji in the first row and 54% open with one. For the 128 written as a 22-year-old in group chats it is 93% and 70%. Hinglish is the weak spot at 12% and 4%; whether it should work is an open question for the user.

- **What the numbers can't show:** "taught" can hardly miss, since a correction outranks everything built in. Most ordinary searches are an emoji's own name or tag, so they guard against damage and don't show progress. The rephrasings were written by the agent, and the carry settings were chosen on them. Real searches from the user are the better test.
- **The loose words are what helped the user's own searches.** With the stand-in list 58% of the first 20 examples were found cold, with Haiku's phrases 55%, with Gemini's looser ones 65%.
- **Still finding nothing before teaching:** chill, petal, disappointment, burnout, weird. Most want an emoji that others use less for that word.
- **Teaching carries to similar wording, not to unrelated words.** After teaching all 20, ordinary searches change 0.14 of 8 emoji per row (`node scripts/eval.ts leak`).
- **The reviewers' complaints about single words are mostly the vocabulary's:** 🧢 before 💯 for "no cap", 🍆 before 🌭 for "sausage", 🥵 first for "mommy". Slang emoji should stay findable, so the fix would be putting the literal one first, in the vocabulary.
- An independent audit on 2026-12-24 wrote 60 mood searches of its own: 58 had a wanted emoji in the first row, before the ranking was improved with its findings.
