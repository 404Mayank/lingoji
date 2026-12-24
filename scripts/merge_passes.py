"""Merges the LLM passes into data/vocabulary.json: {emoji: {phrase: [passes that gave it]}}.

usage: merge_passes.py <workflow journal.jsonl> [<agy output folder>]

Passes from the agy folder are named "loose-...": their prompt asked for far-fetched phrases too.
"""
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PASSES = ROOT / "data/raw/passes"
SKIN = re.compile("[\U0001f3fb-\U0001f3ff]")
MAX_WORDS = 5


def bare(emoji):
    return SKIN.sub("", emoji.strip()).replace("\ufe0f", "")


def main(journal, agy=None):
    known = {bare(e["emoji"]): e["emoji"] for e in json.loads((ROOT / "data/emoji.json").read_text())}
    labels, results = {}, []
    for line in open(journal, encoding="utf-8"):
        row = json.loads(line)
        if row["type"] == "started":
            labels[row["agentId"]] = row["label"]
        elif row["type"] == "result":
            results.append((labels[row["agentId"]], row["result"]))

    out = defaultdict(lambda: defaultdict(set))
    count, unknown, covered = Counter(), Counter(), defaultdict(set)

    def add(emoji, phrase, source):
        phrase = " ".join(re.findall(r"[^\W_]+", re.sub("[’']", "", phrase.lower())))
        if not phrase or len(phrase.split()) > MAX_WORDS:
            count["phrases dropped"] += 1
            return
        out[emoji][phrase].add(source)
        count["phrases"] += 1

    def describe(kind, lines, items):
        batch_emoji = {bare(emoji): emoji for emoji in lines}
        for item in items:
            # The emoji decides. The line number only shows whether the two agree.
            emoji = batch_emoji.get(bare(item["emoji"]))
            if emoji is None:
                count["answers dropped, emoji not in the batch"] += 1
                continue
            if not 1 <= item["line"] <= len(lines) or lines[item["line"] - 1] != emoji:
                count["answers with a wrong line number"] += 1
            covered[kind].add(emoji)
            for phrase in item["phrases"]:
                add(emoji, phrase, kind)

    for label, result in results:
        kind, batch = label.split(":")
        if not result or kind == "searches":
            continue
        if kind == "reverse":
            for item in result["items"]:
                for emoji in item["emojis"]:
                    if bare(emoji) in known:
                        add(known[bare(emoji)], item["search"], kind)
                    else:
                        unknown[emoji] += 1
            continue
        lines = [line.split("\t")[1] for line in (PASSES / f"{batch}.txt").read_text().splitlines()]
        describe(kind, lines, result["items"])
    loose = Counter()
    for path in sorted(Path(agy).glob("*.json")) if agy else []:
        kind = "loose-" + path.stem.split("-")[0]
        for key, entries in json.loads(path.read_text())["answers"].items():
            if kind == "loose-reverse":
                for emoji in entries:
                    if bare(emoji) in known:
                        add(known[bare(emoji)], key, kind)
                    else:
                        unknown[emoji] += 1
            else:
                loose[kind] += 1
                for phrase in entries:
                    add(key, phrase, kind)

    report = [("feelings", "mood"), ("slang", "mood"), ("vibe", "mood"), ("plain", "plain"), ("plain", "flag")]
    for kind, prefix in report:
        want = {l.split("\t")[1] for p in PASSES.glob(f"{prefix}-*.txt") for l in p.read_text().splitlines()}
        missing = want - covered[kind]
        print(f"{kind} ({prefix}): {len(want) - len(missing)} of {len(want)} emoji", " ".join(sorted(missing)[:30]))
    for kind, n in loose.items():
        print(f"{kind}: {n} emoji")
    data = {e: {p: sorted(s) for p, s in sorted(ps.items())} for e, ps in sorted(out.items())}
    (ROOT / "data/vocabulary.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    print(dict(count), "| unknown emoji in reverse:", sum(unknown.values()), unknown.most_common(8))
    agree = Counter(len(s) for ps in out.values() for s in ps.values())
    print("phrases by number of passes that gave them:", dict(sorted(agree.items())))


main(*sys.argv[1:])
