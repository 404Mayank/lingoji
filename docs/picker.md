# Picker

> Source of truth for the emoji picker: what it should feel like, its screens and keys, and how it is built. **Status, 2026-12-25:** v0.1.0 is released, and the user has it on Win+.

## Intent

The picker is where searching by mood happens, and the only place where lingoji learns. What the user asked for, 2026-12-24 and 25:

- **A failed search** says so, asks for the emoji that was meant, and promises it for next time, in few words and a friendly tone.
- **Picking it** allows searching too, as a separate screen where emoji are ticked before going on.
- **Looks and use** both count when planning a screen.
- **The list appears at once,** and the emoji's real name is shown somewhere.
- **The built-in picker's actions,** except "Copy category" and "Edit keyword", and its choice between pasting and copying.
- **What was taught can be removed,** the shortcut for it is visible, and the footer says which word was learned.
- **Enter pastes the first emoji** without selecting anything. "Default action" is the switch for it.
- **One menu lists everything learned,** to remove from.

Reading (agent's): they are in the middle of a message. Opening, typing a word and pressing Enter must never feel slower than the built-in picker or paste the wrong emoji, and teaching must cost seconds, or it won't happen.

## Constraints

Vicinae 0.31.2, checked in its source:

- Every launch runs in a new worker. Opened by a key, it ends about 5 s after the window closes.
- **Enter always runs the first action and Shift+Enter the second,** whatever shortcuts they ask for.
- **A new search selects the first item of the first section.** Other content changes keep the selection by position, not by item.
- Extension grids draw an image or emoji, a title and a subtitle per cell, and section titles. They ignore the `accessory` badge the API offers.
- `navigationTitle` is small grey text in the footer, cut off at the end when it is too long. A toast covers it for 2 s.
- **A screen is sent 17 ms after it changed,** by a timer in the extension's own worker. Anything slow that starts sooner holds that screen back.
- Until new results arrive, Enter acts on the grid still on screen.
- **A selection can be reported late or not at all.** Reports for older results arrive when newer ones are up, and the first result of a new search is often selected without a report. Item ids carry the search they belong to, and an id that isn't on screen counts as the first result.
- **Ctrl+H, J, K and L move the selection** on Linux, unless the user picked other keys. Vicinae's other shortcuts are in its `keybind-manager.cpp`.
- Escape, Backspace on an empty search bar, and losing focus all leave a screen.
- About four rows of 8 fit in the window.

## Screens

### 1. Search

- **Before typing:** "Pinned", then "Recent", the last 16 different emoji used, then "Smileys", "Hearts" and "Hands". All of it comes with the first screen.
- **The footer** starts with the selected emoji's name. After it, the first of these that applies: `Ctrl+Enter also teaches "petal"`, `guess for "petal"  ·  Ctrl+Shift+X drops it`, `learned for "mischief"  ·  Ctrl+Shift+X forgets`. The learned word can be another search than the one typed, when its lesson reached this one.
- **Typing:** results on every keystroke, best first, up to 40. Results under `UNRELATED` (0.6) are left out. In the user's examples and the ordinary searches that took no wanted emoji out of a first row, and it keeps "terrorist" from showing Islamic symbols.
- **Enter** pastes, or copies when "Default action" says so. Shift+Enter does the other one. If the grid is older than the typed text and the selection hasn't moved, it takes the first result for the text as typed, never the emoji left over on screen. Vicinae passes letters on 16 ms late but Enter at once, so Enter waits a moment for them (`LETTERS_LAG_MS`). When the text as typed finds nothing, Enter does nothing. Without the wait, "sob" and a quick Enter pasted the last used emoji.
- **The way out:** the results' title reads `mischief  ·  not here? Ctrl+N`. After the last result, **Not here? Pick it, and it'll show up next time** opens the same screen. A pasted emoji finds only itself, so there it isn't offered.
- **Adaptive learning** ([how it decides](./search-and-learning.md#adaptive-learning)): after a search was left for another one, a paste may put that emoji on trial for the first search. It then takes the last place of that search's first row, and the title says `petal  ·  trying 🥀  ·  not here? Ctrl+N`. Pasting it there teaches it. **Ctrl+Enter** teaches it at once, and is only offered on an emoji that has something to do with the search that was left. A setting turns all of it off. The name and the switch are the user's, 2026-12-24.
- **Nothing fits** (no result reaches 0.6): **Nothing for "xyzzy" yet**, *Pick the emoji you meant, and it'll show up next time.* Enter opens screen 2. Never shown while still loading.

### 2. Which emoji did you mean by "mischief"?

- **The question is the first section's title,** where they are looking, until the first tick. Without results it sits on the first section there is. Then it becomes `Picked for "mischief": 😏 😜  ·  Ctrl+Enter to learn`.
- **Before typing:** the results after the first row, up to the 80th, since the wanted emoji is usually just below it. Then the browse sections.
- **Typing** searches again. The placeholder is *Search by name, look or feeling*.
- **Enter ticks or unticks,** always. A ticked emoji shows `✓ picked` under it; the others keep a blank title so nothing shifts. "Picked" is the last section, so a new search never lands on it. When a search finds nothing, no emoji are listed at all, or Enter would untick a picked one.
- **The footer** says the selected emoji's name and what Enter does to it, then `Ctrl+Enter learns "mischief"`.
- **Ctrl+Enter learns,** and the title and the footer say so once something is ticked. The user asked for that hint, 2026-12-25. It sits in its own section of the action panel, or Vicinae would give it Shift+Enter.
- **Leaving saves a draft, not a lesson.** Ctrl+N on the same word brings the ticks back, and the next opening's first section says `Recent  ·  still picking for "mischief"? Ctrl+N`.

### 3. After learning

Back to screen 1 with the original search, the picked emoji first in the order they were ticked, and the first one selected. A toast says **Got it. "mischief" now brings up 😏 😜**. Enter pastes, so the message they were writing isn't forgotten.

Screen 1 must be empty while screen 2 is open. Otherwise Vicinae keeps the old selection, and Enter pastes the wrong emoji.

### 4. Everything learned

Opened with Ctrl+Shift+L or from the action panel, whatever was typed. A list with one row per word and emoji, the word taught last first, in three sections: **Learned** (ticked, Ctrl+Enter, or a pasted guess), **On trial** (guesses) and **Moved up because you used it** (pastes and copies). Typing filters by word or emoji name. Enter forgets the selected row, as does Ctrl+Shift+X, and a toast says so. It doesn't ask first: teaching something again takes seconds.

## Keys

| Key | Search | Picking |
|:---|:---|:---|
| Enter | Paste, or copy by setting | Tick or untick |
| Shift+Enter | The other one | |
| Ctrl+Enter | Paste and teach the search that was left, when offered | Learn the ticked emoji |
| Ctrl+N | Not here? Pick it | |
| Ctrl+Shift+X | `Forget 😏 for "mischief"`, also drops a guess | |
| Ctrl+Shift+L | Everything learned | |
| Escape | Close | Back, ticks kept as a draft |

Ctrl+Enter always means "teach this". The action panel (Ctrl+B by default, Tab in the user's Vicinae) also has:

- **Paste to kitty:** names the app that gets the paste, when Vicinae knows it.
- **Copy Name** and **Copy Unicode Codepoint**, which gives every part of an emoji made of several.
- **Reset Ranking:** forgets every pick of that emoji and takes it out of "Recent". What was taught on purpose stays.
- **Pin Emoji** and **Unpin Emoji.**
- **Delete Everything Learned,** under Settings: after a yes, deletes the lessons, recent emoji, pins and draft. The user wanted it with the settings, 2026-12-25, but Vicinae's settings page has no buttons. Vicinae's own uninstall removes only the extension and runs nothing of ours, so this is how the words go too.
- **Open the Built-in Picker,** which has arrows, maths and currency signs.

Vicinae is GPL-3 and its extension API is ISC. These follow the built-in picker's actions, written from scratch.

## Learning

- A paste or copy saves a `pick`. Learning ticked emoji saves a `fix`.
- **A paste after a search was left saves a `miss`** for that search, and Ctrl+Enter a `link`, which counts for less than a `fix`. The user asked for that difference, 2026-12-24. Reading (agent's): the emoji someone settles for may not be the one they meant. One link keeps the emoji in the first row, never above a `fix`, and repeating it makes it stronger.
- Forget saves a `forget` for the word the footer names, and removes what that search taught for that emoji, picks included.
- **A misclick:** the same search pasted again within two minutes with another emoji replaces the first pick.
- **An unfinished word:** a correction for "burno" also has to work for "burnout".
- With an empty search, a paste only counts for "Recent".

## Build

- **Where:** `picker/`, a Vicinae extension with one view command, `search`. It bundles the engine from `src/`.
- **Startup:** `scripts/build_index.ts` prepares a binary index, which the engine loads in about 0.2 s. The first screen doesn't wait for it: it needs only the names, a small file of their own (`loadNames`), and the engine loads `FIRST_SCREEN_MS` later. Loading it sooner held the first screen back to 180 to 290 ms; now it takes about 60 (2026-12-25, in Vicinae's runner, without Vicinae's own drawing).
- **The footer follows the selection** without redrawing the grid, which is kept in a `useMemo`. Anything an emoji's actions depend on has to be in its list.
- **Targets:** results within 100 ms of a keystroke, about 35 ms of which are Vicinae's own waits. When keys queue up, only the latest text is searched. Measure a production build; development workers start slower.
- **Files:** in `~/.local/share/lingoji/`, outside Vicinae's folders so that removing the extension doesn't delete them. `lessons.jsonl` has one line per lesson, written synchronously before the window closes. A damaged line is skipped, never dropped from the file. `draft.json` holds unfinished ticks and `pins.json` the pinned emoji.
- **Updates:** once a week the picker asks GitHub for the latest release (`update.ts`) and, from the next opening on, shows `Update Available: 0.2.0` in the action panel, which opens the release page. It installs nothing itself. On by default, agreed with the user on 2026-12-25: hardly anyone would find the switch. The version is the one in `picker/package.json`; raise it with every release.
- **Settings:** Default action (Paste), Adaptive learning (on), checking for updates (on) and skin tone, applied to the emoji that take one (`tone.ts`): most families don't, and come out broken if toned.
- **Installing a change:** `npm run build` in `picker/`, which also prepares the index, then `vicinae 'vicinae://api/extensions/develop/refresh?id=lingoji'`. Vicinae doesn't notice a new extension folder by itself. `install.sh` does the same for everyone else, from the release, and `uninstall.sh` removes it, asking about the learned words.
- **"Worker lingoji:search exited with code 1"** in Vicinae's log after every close is Vicinae ending the worker, not a crash.
- **Win+.** opens it since 2026-12-25, when the user made it their default. The built-in picker moved to Win+Shift+.

## Not built

- Pasting several emoji at once.
- More than one draft, or a way to discard one.

## How to verify

- `npm test` in the repo root and in `picker/`.
- `npm run test:flows` in `picker/`: builds the picker into a scratch folder and uses it in Vicinae's own extension runner, without a window. It covers what is sent, saved and pasted, not how it looks. `picker/test/flows/driver.ts` can drive any other flow.
- Tests that need a window stay off the user's desktop. They asked for headless gamescope (2026-12-24). A second Vicinae on `Xvfb` also worked, on 2026-12-25, and showed a footer bug that the flow tests had missed:
  - Start it with `env -i` and `dbus-run-session`, `QT_QPA_PLATFORM=xcb`, `QT_QUICK_BACKEND=software`, and its own `HOME`, `XDG_RUNTIME_DIR` and other `XDG_*` folders, with the extension copied into its data folder.
  - **Set `input_server.enabled` to false in its settings, and never press Enter on an emoji.** Otherwise the paste could be typed into the user's real windows. To show what a paste leads to, write the lesson to its log.
  - Type with `xdotool`, take pictures with `import -window root`. Afterwards stop every process that has that `HOME`; the server outlives `dbus-run-session`.
  - Seen this way: the first screen, results, a guess, the learned footer, the Ctrl+Enter hint and the list of everything learned.
- Tried in Vicinae on 2026-12-24 with simulated keys: everything below except the paste arriving. With simulated keys not even the built-in picker's paste arrives, so that needs a real keyboard. Letters typed within about 0.05 s of the window opening are lost.
- By hand in Vicinae:
  1. Search and paste into a text field, then type and press Enter as fast as possible.
  2. A failed search through all three screens, ticking a second emoji after a new search.
  3. Escape while ticking, then Ctrl+N on the same word.
  4. Retype after a miss, then Ctrl+Enter.
  5. The taught word after reopening.
