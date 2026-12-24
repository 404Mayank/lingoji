"""Runs loose vocabulary passes through Antigravity's CLI (agy), in waves, watching the account's quota.

usage: agy_passes.py [--model NAME] [--wave 8] [--floor 15] [--only JOB[,JOB]] [--out DIR]

Each perspective covers every mood emoji before the next one starts, most useful first. After each wave
the quota is checked. The run stops when it is under --floor percent or when half the wave failed, and
skips the rest. Finished jobs are kept, so running it again picks up what is missing.
"""
import argparse
import json
import re
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PASSES = ROOT / "data/raw/passes"
TIMEOUT = 400

PERSPECTIVES = {
    "slang": "Slang. Internet and texting slang from any recent year and any English-speaking country, abbreviations, "
             "meme phrases, and what people say out loud when they'd send it.",
    "association": "Free association. Start from the picture and from the mood, and keep jumping to the next word it "
                   "brings to mind, two or three jumps away. Include the double meanings of each word on the way.",
    "feelings": "Feelings. Every emotion, mood, state of mind and energy level it can express, from mild to extreme, "
                "sincere or not.",
    "words": "Single words only. Adjectives, verbs, exclamations, interjections and sounds someone would blurt out "
             "instead of sending it.",
    "irony": "Irony and drama. Sarcastic, melodramatic, passive-aggressive, self-deprecating and inside-joke uses, and "
             "which feelings it stands in for when people don't mean it literally.",
    "situations": "Situations. What just happened, or what is about to: at school, work, home, on dates, online, with "
                  "friends, with money, with your body, with your plans.",
    "looks": "Looks. What someone who forgot its name would describe: parts, small details, shapes, colours, textures, "
             "what the face, body or hands are doing, what it looks like it's about to do.",
    "flirting": "Attraction and attitude. Flirting, teasing, desire, innuendo, confidence, jealousy, rejection, awkward "
                "moments, and showing off. For emoji with no such use, give the social situations they come up in.",
    "culture": "Culture. Memes, music, films, games, sport, fandoms, celebrities, holidays, sayings and online "
               "communities where it has a meaning of its own.",
    "confusion": "Mix-ups. Wrong names people give it, what they mistake it for, common misspellings of the words "
                 "they'd search, and words for similar emoji that would make them settle for this one.",
}
PLAIN = ("Everything. Everyday names and nicknames, parts and details, related things and activities, occasions, moods, "
         "sayings, and slang or joke meanings.")

PROMPT = """You are writing search vocabulary for an emoji picker. People search it by mood, slang and situation, \
and often type a word only loosely connected to the emoji they want. Your job is to catch those loose words.

Your angle for every emoji below:
{question}

Write {count} phrases per emoji from that angle. Throw in everything that could plausibly make someone want this \
emoji, far-fetched links included. Missing a word people use is worse than including an odd one.

- Lowercase, 1 to 4 words, no emoji, no hashtags. Favour single words.
- Real words and slang only; don't make up slang.
- Think about each emoji on its own; don't reuse one list for similar ones.
- Swearing, flirting and dark humour are fine where people really use them.
- Cover every line, in order. Don't use tools, files or the web.

Answer with exactly one line per emoji and nothing else, in this format:
number | emoji | phrase, phrase, phrase

The emoji (number, emoji, official name):
{lines}"""

REVERSE = """Each line below is something a person typed into an emoji picker because of a mood, reaction, slang or \
situation. For each, give the 8 to 12 emoji they might want, best first. Judge by how people really use emoji in chats, \
including ironic and joke use, and include a few less obvious picks. Use plain emoji without skin tones. Don't use \
tools, files or the web.

Answer with exactly one line per search and nothing else, in this format:
number | search | emoji emoji emoji

The searches:
{lines}"""


def jobs():
    """name -> (prompt, the first column every answer line must repeat)"""
    def batches(lines, size):
        count = -(-len(lines) // size)
        return [lines[b::count] for b in range(count)]

    def emoji(prefix):
        return [l.split("\t", 1)[1] for p in sorted(PASSES.glob(f"{prefix}-*.txt")) for l in p.read_text().splitlines()]

    def number(lines):
        return "\n".join(f"{n} | {line}" for n, line in enumerate(lines, 1))

    out = {}

    def describe(name, question, count, lines):
        out[name] = (PROMPT.format(question=question, count=count, lines=number(l.replace("\t", " | ") for l in lines)),
                     [l.split("\t")[0] for l in lines])

    for name, question in PERSPECTIVES.items():
        for b, lines in enumerate(batches(emoji("mood"), 40)):
            describe(f"{name}-{b:02}", question, "40 to 60", lines)
        if name == "association":
            vocabulary = json.loads((ROOT / "data/vocabulary.json").read_text())
            searches = sorted({p for ps in vocabulary.values() for p, src in ps.items() if "reverse" in src})
            for b, lines in enumerate(batches(searches, 60)):
                out[f"reverse-{b:02}"] = (REVERSE.format(lines=number(lines)), lines)
    for b, lines in enumerate(batches(emoji("plain"), 60)):
        describe(f"plain-{b:02}", PLAIN, "20 to 30", lines)
    return out


def quota():
    """Lowest remaining percentage over all limits, and all of them as text."""
    text = subprocess.run(["agy", "usage"], capture_output=True, text=True, timeout=60, stdin=subprocess.DEVNULL).stdout
    left = re.findall(r"(\w+) Limit Remaining\t([\d.]+)%", text)
    if not left:
        sys.exit(f"can't read the quota: {text[:300]}")
    return min(float(x) for _, x in left), ", ".join(f"{n.lower()} {x}%" for n, x in left)


def bare(text):
    return text.strip().replace("\ufe0f", "").lower()


def parse(text, keys):
    """Answer lines whose second column is one we asked about: {key: [entries]}."""
    known, out = {bare(k): k for k in keys}, {}
    for line in text.splitlines():
        parts = line.split("|", 2)
        if len(parts) == 3 and bare(parts[1]) in known:
            out[known[bare(parts[1])]] = [e.strip() for e in re.split(r"[,\s]+" if " " in parts[2].strip() and "," not in parts[2] else ",", parts[2]) if e.strip()]
    return out


def run(name, job, model, out):
    prompt, keys = job
    started = time.time()
    with tempfile.TemporaryDirectory(prefix="agy-") as empty:
        try:
            p = subprocess.run(
                ["agy", "--dangerously-skip-permissions", "--model", model, "--output-format", "json", "--print", prompt],
                cwd=empty, capture_output=True, text=True, timeout=TIMEOUT, stdin=subprocess.DEVNULL)
        except subprocess.TimeoutExpired:
            return name, f"timed out after {TIMEOUT}s"
    try:
        reply = json.loads(p.stdout)
    except ValueError:
        return name, f"exit {p.returncode}: {(p.stderr or p.stdout)[-300:]!r}"
    answers = parse(reply.get("response", ""), keys)
    if len(answers) < 0.9 * len(keys):
        (out / f"{name}.failed").write_text(p.stdout)
        return name, f"covered {len(answers)} of {len(keys)}, status {reply.get('status')}: {reply.get('response', '')[-200:]!r}"
    result = {"model": model, "seconds": round(time.time() - started), "usage": reply.get("usage"), "answers": answers}
    (out / f"{name}.json").write_text(json.dumps(result, ensure_ascii=False))
    return name, None


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--model", default="gemini-helium-medium")
    a.add_argument("--wave", type=int, default=8)
    a.add_argument("--floor", type=float, default=15)
    a.add_argument("--only")
    a.add_argument("--out", default=str(ROOT / "data/raw/agy"))
    a = a.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    todo = jobs()
    if a.only:
        todo = {k: todo[k] for k in a.only.split(",")}
    names = [n for n in todo if not (out / f"{n}.json").exists()]
    left, limits = quota()
    print(f"{len(names)} jobs to run, {len(todo) - len(names)} already done, quota left: {limits}", flush=True)
    for w in range(0, len(names), a.wave):
        if left < a.floor:
            print(f"STOPPED: quota {left}% is under {a.floor}%. Skipped {len(names) - w} jobs.", flush=True)
            return
        wave = names[w:w + a.wave]
        with ThreadPoolExecutor(a.wave) as pool:
            failed = {n: e for n, e in pool.map(lambda n: run(n, todo[n], a.model, out), wave) if e}
        left, limits = quota()
        print(f"wave {w // a.wave + 1} of {-(-len(names) // a.wave)}: {len(wave) - len(failed)} of {len(wave)} ok, "
              f"quota left: {limits}", flush=True)
        for n, e in failed.items():
            print(f"  {n}: {e}", flush=True)
        if len(failed) * 2 >= len(wave):
            print(f"STOPPED after a failed wave. Skipped {len(names) - w - len(wave)} jobs.", flush=True)
            return
    print("all done", flush=True)


main()
