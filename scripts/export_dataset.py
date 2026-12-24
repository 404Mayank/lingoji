"""Writes the dataset to build/dataset/, ready to look at and upload: our own phrases and the dataset card.

Uploading is a separate step, on the user's word: hf upload <name> build/dataset --repo-type dataset
"""
import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
out = ROOT / "build/dataset"
shutil.rmtree(out, ignore_errors=True)
out.mkdir(parents=True)
vocabulary = json.loads((ROOT / "data/vocabulary.json").read_text())
rows = [{"emoji": emoji, "phrase": phrase, "passes": passes, "count": len(passes)}
        for emoji, phrases in vocabulary.items()
        for phrase, passes in sorted(phrases.items(), key=lambda x: (-len(x[1]), x[0]))]
(out / "emoji-phrases.jsonl").write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows))
shutil.copy(ROOT / "docs/dataset-card.md", out / "README.md")
print(f"{len(rows)} rows, {len(vocabulary)} emoji, {len({r['phrase'] for r in rows})} phrases")
