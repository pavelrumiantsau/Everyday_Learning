"""Russian-translated Tatoeba examples for Spanish course words (docs/ES-PLAN.md P1) → content/es/examples-ru.yaml.

Usage:
  python3 scripts/es-examples.py            # adds entries for course words that have none yet (existing ones are kept)
  python3 scripts/es-examples.py --show     # prints the picks without writing

For each word/phrase of content/es/course/basics.yaml: up to 3 Spanish–Russian Tatoeba pairs (scripts/tatoeba.py es-ru
index), copied verbatim with their sentence ids. Match: the exact word (any present-tense form for verbs with a table in
content/es/conjugations.yaml), or the whole phrase. Preferred: 3–7 words, few words outside the A1 vocabulary, not used
for another course word already. Needs `pnpm build` first (reads the built content). Review the output by eye.
"""

from __future__ import annotations

import json
import os
import re
import sys

import yaml

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tatoeba import load  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "content", "es", "examples-ru.yaml")
PER_ITEM = 3
FUNCTION_WORDS = set(
    "el la los las un una unos unas de del a al en y o que es no sí mi mis tu tus su sus me te se nos lo le les con por para "
    "muy más este esta esto ese esa eso aquí allí tom mary hay yo tú él ella usted nosotros vosotros ellos ellas ustedes "
    "pero también bien mal ya".split()
)
# Course ids whose picks were all rejected by hand: the script must not add them again (keep this list when reviewing).
REJECTED = set(
    "es-p-6104 es-w-2348 es-p-6106 es-p-6201 es-p-6205 es-p-6208 es-p-6209 es-p-6304 es-p-6314 es-p-6411 es-w-2247 es-w-6402 es-w-6430 es-p-6506 es-p-6508 es-p-6553 es-p-6603 es-p-6607 es-p-6655 es-w-6751".split()
)
TOKEN = re.compile(r"[\wáéíóúüñ]+", re.I)


def toks(s: str) -> list[str]:
    return [t.lower() for t in TOKEN.findall(s)]


def main() -> None:
    show = "--show" in sys.argv
    items = {i["id"]: i for i in json.load(open(os.path.join(ROOT, "apps/worker/src/generated/content.json"), encoding="utf8"))}
    course = yaml.safe_load(open(os.path.join(ROOT, "content/es/course/basics.yaml"), encoding="utf8"))
    course_ids = [i for u in course["units"] for i in u.get("phrases", []) + u.get("words", [])]
    known = set(FUNCTION_WORDS)
    for it in items.values():
        if it["id"].startswith("es-") and it.get("cefr") == "A1":
            for t in toks(it["text"]):
                known |= {t, t + "s", t + "es"}
            for forms in (it.get("conj") or {}).values():
                for f in forms:
                    known |= set(toks(f))
    existing = yaml.safe_load(open(OUT, encoding="utf8")) if os.path.exists(OUT) else None
    existing = existing or {}
    pairs = load("es-ru")
    # index: token → sentence ids (short sentences only)
    index: dict[str, list[int]] = {}
    tok_of: dict[int, list[str]] = {}
    for sid, (es, ru) in pairs.items():
        ts = toks(es)
        if not (2 <= len(ts) <= 8) or len(ru) > 80:
            continue
        tok_of[sid] = ts
        for t in set(ts):
            index.setdefault(t, []).append(sid)
    used: set[int] = {int(e["source"].split(":")[1]) for v in existing.values() for e in v}
    out = dict(existing)
    for iid in course_ids:
        if iid in out or iid in REJECTED:
            continue
        it = items[iid]
        own_ru = [e for e in it.get("examples", []) if re.search(r"[а-яё]", e["translation"], re.I)]
        need = PER_ITEM - len(own_ru)
        if need <= 0:
            continue
        have = {e["source"] for e in own_ru}
        target = toks(it["text"].replace("…", " "))
        forms = [toks(f) for f in (it.get("conj") or {}).get("presente", [])] or [target]
        if not target:
            continue
        cands: set[int] = set()
        for f in forms:
            if not f:
                continue
            ids = set(index.get(f[0], []))
            for sid in ids:
                ts = tok_of[sid]
                if any(ts[k : k + len(f)] == f for k in range(len(ts) - len(f) + 1)):
                    cands.add(sid)
        def score(sid: int) -> tuple:
            ts = tok_of[sid]
            unknown = sum(1 for t in ts if t not in known)
            return (unknown, abs(len(ts) - 4), sid in used, len(pairs[sid][0]), sid)
        picks = [s for s in sorted(cands, key=score) if f"tatoeba:{s}" not in have][:need]
        if not picks:
            continue
        used |= set(picks)
        out[iid] = [{"text": pairs[s][0], "translation": pairs[s][1], "source": f"tatoeba:{s}"} for s in picks]
    if show:
        for iid, exs in out.items():
            print(f"{iid} {items[iid]['text']}")
            for e in exs:
                print(f"    {e['text']}  —  {e['translation']}  ({e['source']})")
        return
    with open(OUT, "w", encoding="utf8", newline="\n") as f:
        f.write(
            "# More examples for Spanish course words (docs/ES-PLAN.md P1): id → Tatoeba pairs with Russian translations.\n"
            "# Tatoeba (tatoeba.org), CC-BY 2.0 FR — copied verbatim by sentence id; picked by scripts/es-examples.py, checked by eye.\n"
            "# Merged at build: they come first, then the item's own examples with a Russian translation (English ones are dropped\n"
            "# for these words, so every example of a course word is translated into Russian).\n"
        )
        for iid in course_ids:
            if iid not in out:
                continue
            f.write(f"{iid}:  # {items[iid]['text']}\n")
            for e in out[iid]:
                f.write("  - " + json.dumps(e, ensure_ascii=False).replace('{"text"', '{ text').replace('", "translation"', '", translation').replace('", "source"', '", source').rstrip("}") + " }\n")
    print(f"{len(out)} items → {os.path.relpath(OUT, ROOT)}")


if __name__ == "__main__":
    main()
