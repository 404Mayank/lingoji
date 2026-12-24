"""Builds data/table.{words,bin}, data/emoji.json and test/ordinary-searches.json from data/raw/.

Where the raw files come from: docs/data-sources.md. Needs numpy.
"""
import gzip
import json
import re
import struct
import unicodedata
from collections import Counter
from math import log
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data/raw"
VARIANT = re.compile("\u200d[\u2640\u2642]\ufe0f?|\u200d\u27a1\ufe0f?")  # man, woman, facing right
TWITTER_ROWS = 400_000
KEEP_WORDS = 150_000   # most common Twitter words kept; vocabulary words are always kept
MODEL_DIMS = 156       # Model2Vec's 512 dimensions, reduced
FRAGMENT_TRUST = 0.3   # weight of a Model2Vec vector pieced together from word fragments; 0 without a Twitter one
NEWEST = 17            # Unicode emoji version; fonts and Vicinae can't draw later ones yet
ONE_SOURCE = 0.8       # weight of a phrase only one source gave; it reaches 1 at FULL_AGREEMENT sources
FULL_AGREEMENT = 17   # a mood emoji has about this many sources
RARE = 1e-3            # smooth inverse frequency constant: higher ignores fewer common words

# Borrowed phrases left out for the same reason as those removed from our own passes.
LEFT_OUT = {"👱\u200d♀": ["dumb blonde"], "🪗": ["gypsy"], "🔯": ["occult"]}


def clean(phrase):
    plain = "".join(c for c in unicodedata.normalize("NFKD", phrase) if not unicodedata.combining(c))
    return " ".join(re.findall(r"[^\W_]+", re.sub("[’']", "", plain.lower())))


def bare(emoji):
    return emoji.replace("\ufe0f", "")


def browse(group, subgroup):
    """The section an emoji is shown in before anything is typed, if any."""
    if group == 0 and subgroup not in ("cat-face", "monkey-face"):
        return "Hearts" if subgroup == "heart" else "Smileys"
    return "Hands" if group == 1 and subgroup.startswith("hand") else None


def build_emoji():
    """Every emoji with its phrases, each weighted by how many sources gave it."""
    raw = json.loads((RAW / "remco28-emoji.json").read_text())
    emoji = raw["emoji"]
    terms = json.loads((RAW / "remco28-terms.json").read_text())["terms"]
    extra = {}
    if (ROOT / "data/vocabulary.json").exists():
        extra = {bare(e): ps for e, ps in json.loads((ROOT / "data/vocabulary.json").read_text()).items()}
    out = []
    for e in emoji:
        if e["g"] == 2 or e["v"] > NEWEST:  # group 2 is skin tones and hair, not emoji on their own
            continue
        codes = [c.replace("_", " ") for c in e.get("sc", [])]
        passes = extra.get(bare(e["e"])) or extra.get(bare(VARIANT.sub("", e["e"]))) or {}
        votes = Counter()
        for source in (e["t"] + codes, terms.get(e["h"], [])):
            votes.update(dict.fromkeys(map(clean, source), 1))
        for phrase in LEFT_OUT.get(bare(e["e"]), ()):
            votes.pop(phrase, None)
        for phrase, sources in passes.items():
            votes[phrase] += len(sources)
        votes.pop("", None)
        loose = [p for p, n in votes.items() if n == 1 and passes.get(p, [""])[0].startswith("loose-")]
        for p in loose:
            del votes[p]
        phrases = [[p, round(ONE_SOURCE + (1 - ONE_SOURCE) * min(1, log(n, FULL_AGREEMENT)), 3)]
                   for p, n in votes.items()]
        entry = {"emoji": e["e"], "name": e["n"], "phrases": phrases, "loose": loose}
        if section := browse(e["g"], raw["subgroups"][str(e["sg"])]):
            entry["browse"] = section
        out.append(entry)
    (ROOT / "data/emoji.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    return out


def build_ordinary():
    sources = json.loads((RAW / "remco28-eval.json").read_text())["sources"]
    out = [{"query": x["q"], "anyOf": x["groups"][0]}
           for k in ("personas", "heldout_tune", "heldout_test") for x in sources[k] if x["kind"] == "single"]
    (ROOT / "test/ordinary-searches.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n")
    return out


def twitter():
    rank = {}
    with gzip.open(RAW / "glove-twitter-25.gz", "rt", encoding="utf-8", errors="replace") as f:
        f.readline()
        for i, line in enumerate(f):
            if i >= TWITTER_ROWS:
                break
            rank.setdefault(line.split(" ", 1)[0], i)
    m = np.memmap(RAW / "glove-twitter-100.top400k.npy", "<f4", "r", offset=128, shape=(TWITTER_ROWS, 100))
    common = m[:50_000]
    mean = common.mean(0)
    # The first two directions mostly encode frequency and language, not meaning.
    top = np.linalg.svd(common[::5] - mean, full_matrices=False)[2][:2]
    return rank, lambda rows: (lambda x: x - (x @ top.T) @ top)(m[rows] - mean)


def model():
    with open(RAW / "potion-base-32M.safetensors", "rb") as f:
        header = json.loads(f.read(struct.unpack("<Q", f.read(8))[0]))
        m = np.frombuffer(f.read(), "<f4").reshape(header["embeddings"]["shape"])
    ids = json.loads((RAW / "potion-base-32M.tokenizer.json").read_text())["model"]["vocab"]

    def pieces(word):
        out, start = [], 0
        while start < len(word):
            for end in range(len(word), start, -1):
                i = ids.get(("##" if start else "") + word[start:end])
                if i is not None:
                    out.append(i)
                    start = end
                    break
            else:
                return []
        return out

    return m, pieces


def unit(x):
    n = np.linalg.norm(x, axis=1, keepdims=True)
    return np.divide(x, n, out=np.zeros_like(x), where=n > 0)


def main():
    emoji, ordinary = build_emoji(), build_ordinary()
    vocab = {w for e in emoji for p in [clean(e["name"]), *(p for p, _ in e["phrases"]), *e["loose"]] for w in p.split()}
    rank, tw_vectors = twitter()
    words = [w for w in rank if re.fullmatch(r"[a-z0-9]{1,24}", w)][:KEEP_WORDS]
    words += sorted(vocab - set(words))

    known = np.array([rank.get(w, -1) for w in words])
    a = np.zeros((len(words), 100), "f4")
    a[known >= 0] = unit(tw_vectors(known[known >= 0]))

    m, pieces = model()
    b = np.zeros((len(words), m.shape[1]), "f4")
    trust = np.zeros((len(words), 1), "f4")
    for i, w in enumerate(words):
        p = pieces(w)
        if p:
            b[i] = m[p].mean(0)
            trust[i] = 1 if len(p) == 1 else FRAGMENT_TRUST if known[i] >= 0 else 0
    sample = unit(b[trust[:, 0] == 1])
    axes = np.linalg.eigh(sample.T @ sample)[1][:, ::-1][:, :MODEL_DIMS]
    b = unit(unit(b) @ axes) * trust

    x = np.hstack([a, b])
    peak = np.abs(x).max(1, keepdims=True)
    rows = np.round(np.divide(x, peak, out=np.zeros_like(x), where=peak > 0) * 127).astype("i1")
    order = np.where(known >= 0, known + 1, TWITTER_ROWS)
    share = 1 / (order * np.log(1_200_000))  # Zipf's law: the table has ranks but no counts
    weights = (RARE / (RARE + share)).astype("<f4")

    # Sorted the way JavaScript compares strings, because the engine looks words up by halving the list.
    by_name = np.array(sorted(range(len(words)), key=lambda i: words[i].encode("utf-16-be")))
    (ROOT / "data/table.words").write_text("\n".join(words[i] for i in by_name))
    with open(ROOT / "data/table.bin", "wb") as f:
        f.write(struct.pack("<I", x.shape[1]) + by_name.astype("<u4").tobytes()
                + weights[by_name].tobytes() + rows[by_name].tobytes())
    print(f"{len(words)} words x {x.shape[1]}, {len(emoji)} emoji, "
          f"{sum(len(e['phrases']) + 1 for e in emoji)} meanings, "
          f"{sum(len(e['loose']) for e in emoji)} loose phrases, {len(ordinary)} ordinary searches")


main()
