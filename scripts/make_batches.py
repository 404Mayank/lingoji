"""Splits the emoji into batch files for the LLM vocabulary passes, in data/raw/passes/.

Lines are numbered from 1 in every file: agents given any other numbering sometimes renumber.
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data/raw"
OUT = RAW / "passes"
VARIANT = re.compile("\u200d[\u2640\u2642]\ufe0f?|\u200d\u27a1\ufe0f?")

# Emoji people send for a mood rather than for the thing itself: these get every pass.
EXPRESSIVE = {
    "emotion", "heart", "monkey-face", "body-parts", "person-gesture", "person-fantasy", "person-resting",
    "plant-flower", "event", "award-medal", "religion", "sky-weather", "warning", "money",
}
EXPRESSIVE_OBJECTS = """
🐐 🐍 🦋 🐀 🐷 🐸 🦥 🐢 🦄 🐺 🦅 🦆 🦈 🐝 🪳 🕷️ 🐑 🐔 🐣 🕊️ 🦁 🐻 🐶 🐱 🍀 🍂 🌵 🌱 🍑 🍆 🍒 🌶️ 🍿 🧂 🧊 🍼 ☕ 🍵 🧋 🍷 🍸 🥂 🍻 🍾 🥤 🎂
🚀 🗿 🪐 ⏰ ⌛ ⏳ 🎭 🎯 🎲 🎰 🃏 🧩 🎮 🏆 👑 💎 💍 💄 👠 🕶️ 🧢 🎓 🎵 🎶 🎤 🎧 🎻 📉 📈 💻 📱 📵 💡 🔦 🕯️ 📚 ✏️ 📝 💼 📌 🗑️ 🔒 🔓 🔑
🔪 💣 🧨 ⚔️ 🛡️ 🔫 🪓 ⛓️ 💉 💊 🩹 🧪 🧬 🪦 ⚰️ 🚬 🧿 🪞 🛏️ 🧸 🧻 🧹 🪩 🚩 🏳️ 🏁 🏴‍☠️ 🏳️‍🌈 ✅ ❌ ❓ ❗ ‼️ ⁉️ 💯 🆘 🔁 ♻️ 🔇 📣 🔔 👀 🚪 🩸 🪄 🔮 🎁 🎈
""".split()


def main():
    raw = json.loads((RAW / "remco28-emoji.json").read_text())
    emoji = json.loads((ROOT / "data/emoji.json").read_text())
    group = {e["e"]: (e["g"], raw["subgroups"][str(e["sg"])]) for e in raw["emoji"]}
    bare = lambda s: s.replace("\ufe0f", "")
    all_bare = {bare(e["emoji"]) for e in emoji}
    objects = {bare(o) for o in EXPRESSIVE_OBJECTS}
    assert not objects - all_bare, objects - all_bare

    sets = {"mood": [], "plain": [], "flag": []}
    for e in emoji:
        g, sub = group[e["emoji"]]
        parent = bare(VARIANT.sub("", e["emoji"]))
        if parent != bare(e["emoji"]) and parent in all_bare:
            continue  # man, woman and direction variants take their parent's phrases
        line = f"{e['emoji']}\t{e['name']}"
        if g == 0 or sub in EXPRESSIVE or sub.startswith("hand") or bare(e["emoji"]) in objects:
            sets["mood"].append(line)
        else:
            sets["flag" if g == 9 else "plain"].append(line)

    OUT.mkdir(parents=True, exist_ok=True)
    for name, size in (("mood", 20), ("plain", 45), ("flag", 90)):
        lines = sets[name]
        count = -(-len(lines) // size)
        for b in range(count):
            # Every count-th emoji, so near-identical ones don't share a batch and get copied phrases.
            part = lines[b::count]
            (OUT / f"{name}-{b:02}.txt").write_text("".join(f"{n}\t{line}\n" for n, line in enumerate(part, 1)))
        print(name, len(lines), "emoji in", count, "batches")


main()
