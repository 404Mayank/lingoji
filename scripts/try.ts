// The picker's engine and lesson log from the command line, for trying things out.
// XDG_DATA_HOME=<scratch folder> node scripts/try.ts search <query> [count]
// XDG_DATA_HOME=<scratch folder> node scripts/try.ts fix|link|pick|forget <query> <emoji>...
// Needs `npm run build` in picker/ first, for the prepared index.
import { Store } from "../picker/src/store.ts";
import { Engine, type Lesson } from "../src/engine.ts";

if (!process.env.XDG_DATA_HOME) throw new Error("Set XDG_DATA_HOME to a scratch folder: without it this writes to the user's own lessons.");
const store = new Store();
const engine = Engine.load(new URL("../picker/assets/index", import.meta.url).pathname, store.lessons());
const [command, query = "", ...rest] = process.argv.slice(2);
if (command === "search") {
  const hits = engine.search(query, Number(rest[0] ?? 24));
  for (let i = 0; i < hits.length; i += 8) console.log(hits.slice(i, i + 8).map((h) => `${h.emoji} ${h.score.toFixed(2)}`).join("  "));
  if (!hits.length) console.log("nothing");
} else if (["fix", "link", "pick", "forget"].includes(command)) {
  const lesson: Lesson = { kind: command as Lesson["kind"], query, emojis: rest, at: Date.now() };
  const learned = engine.learn(lesson);
  if (learned) store.save(lesson);
  console.log(learned ? "saved" : "nothing to learn from that");
} else throw new Error("usage: try.ts search|fix|link|pick|forget <query> ...");
