// Prepares the engine's data so that it loads in about 0.2 s instead of 0.9.
// node scripts/build_index.ts <output folder>
import { cpSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { buildMeanings, saveMeanings } from "../src/meanings.ts";
import { WordTable } from "../src/table.ts";

const data = new URL("../data/", import.meta.url).pathname;
const out = process.argv[2];
if (!out) throw new Error("usage: build_index.ts <output folder>");
mkdirSync(out, { recursive: true });
const entries = JSON.parse(readFileSync(join(data, "emoji.json"), "utf8"));
saveMeanings(join(out, "index.meanings"), buildMeanings(WordTable.load(join(data, "table")), entries));
for (const kind of ["words", "bin"]) cpSync(join(data, `table.${kind}`), join(out, `index.table.${kind}`));
