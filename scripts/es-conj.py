"""Spanish conjugation tables for the course drill (docs/ES-PLAN.md P3), taken from English Wiktionary.

Usage:
  python3 scripts/es-conj.py es-w-0038 es-w-0014 …     # prints YAML entries for content/es/conjugations.yaml

Each verb id is looked up in the built content (run `pnpm build` first), its Wiktionary page is fetched (one request per verb,
1 s apart, cached in .cache/es-conj/) and the Spanish conjugation table is read: one row per tense, the six persons yo, tú,
él/ella/usted, nosotros, vosotros, ellos/ellas/ustedes (the tú form, not vos). Source: https://en.wiktionary.org,
CC BY-SA 4.0. Review the output before adding it — never type forms by hand.
"""

import html
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# Wiktionary row title → tense key in conjugations.yaml
TENSES = {
    "presente de indicativo": "presente",
    "pretérito perfecto simple de indicativo": "indefinido",
    "pretérito imperfecto de indicativo": "imperfecto",
}


CACHE = ROOT / ".cache/es-conj"


def fetch(title: str) -> str:
    """The page HTML, cached in .cache/es-conj/<title>.json; waits and retries when rate-limited (HTTP 429)."""
    cached = CACHE / f"{title}.json"
    if cached.exists():
        return json.loads(cached.read_text("utf8"))["parse"]["text"]
    for attempt in range(5):
        try:
            data = download(title)
            break
        except urllib.error.HTTPError as e:
            if e.code != 429 or attempt == 4:
                raise
            time.sleep(10 * (attempt + 1))
    CACHE.mkdir(parents=True, exist_ok=True)
    cached.write_text(json.dumps(data, ensure_ascii=False), "utf8")
    return data["parse"]["text"]


def download(title: str) -> dict:
    url = "https://en.wiktionary.org/w/api.php?" + urllib.parse.urlencode(
        {"action": "parse", "page": title, "prop": "text", "format": "json", "formatversion": 2}
    )
    req = urllib.request.Request(url, headers={"User-Agent": "everyday-learning-content-check/1.0"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def table(page: str) -> dict[str, list[str]]:
    page = page[page.find('id="Spanish"') :]
    out: dict[str, list[str]] = {}
    for title, key in TENSES.items():
        m = re.search(rf'title="{re.escape(title)}">[^<]*</span>\s*</th>(.*?)</tr>', page, re.S)
        if not m:
            continue
        forms = []
        for cell in re.findall(r"<td[^>]*>(.*?)</td>", m.group(1), re.S):
            first = re.split(r"<sup>|<br", cell)[0]  # the tú form comes first, vos after <sup>
            forms.append(re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", first))).strip())
        if len(forms) == 6 and all(forms):
            out[key] = forms
    return out


def main() -> None:
    items = {i["id"]: i for i in json.loads((ROOT / "apps/worker/src/generated/content.json").read_text("utf8"))}
    for n, vid in enumerate(sys.argv[1:]):
        item = items.get(vid)
        if not item:
            sys.exit(f"unknown id {vid}")
        if n:
            time.sleep(1)
        t = table(fetch(item["text"]))
        if "presente" not in t:
            print(f"# {vid} {item['text']}: no table found", file=sys.stderr)
            continue
        print(f"{vid}:  # {item['text']}")
        for key, forms in t.items():
            print(f"  {key}: [{', '.join(forms)}]")


if __name__ == "__main__":
    main()
