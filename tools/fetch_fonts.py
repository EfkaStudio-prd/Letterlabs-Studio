#!/usr/bin/env python3
"""Fetch static OFL display fonts matching the Aksorn3D catalog.

Families/weights mirror the Aksorn3D font dropdown (Thai/Latin
display families, almost all Google Fonts OFL). Neon 3D is their
proprietary script font — not fetched; see FONTS.md TODO.

Downloads TTFs to assets/fonts/ + OFL license texts, and writes
assets/fonts/FONTS.md manifest. Usage: python3 tools/fetch_fonts.py
"""

import re
import ssl
import urllib.request
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "assets" / "fonts"
CTX = ssl.create_default_context()
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/534.30"}

# family -> weights (Aksorn catalog uses the bold/display cuts)
FAMILIES = {
    "Kanit": [700, 800],
    "Prompt": [700, 800],
    "Sarabun": [700, 800],
    "Mitr": [600, 700],
    "Chonburi": [400],
    "Charmonman": [700],
    "Chakra Petch": [700],
    "Itim": [400],
    "Srisakdi": [700],
    "Pridi": [600],
    "Bebas Neue": [400],
    "Anton": [400],
    "Be Vietnam Pro": [800],
    "Noto Sans Lao": [700],
    "Noto Sans Lao Looped": [700],
    "Noto Serif Lao": [700],
    "Phetsarath": [400],
    "Noto Sans Myanmar": [700],
    "Padauk": [700],
    "Noto Serif Myanmar": [700],
    "Kantumruy Pro": [700],
    "Noto Sans Khmer": [700],
    "Battambang": [700],
    "Koulen": [400],
    "Moul": [400],
}


def fetch(url, ua=True, timeout=40):
    req = urllib.request.Request(url, headers=UA if ua else {})
    with urllib.request.urlopen(req, timeout=timeout, context=CTX) as r:
        return r.read()


def slug(family):
    return family.lower().replace(" ", "").replace("-", "")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    lic_dir = OUT / "licenses"
    lic_dir.mkdir(exist_ok=True)
    rows = []
    for family, weights in FAMILIES.items():
        q = ";".join(str(w) for w in weights)
        css_url = f"https://fonts.googleapis.com/css2?family={family.replace(' ', '+')}:wght@{q}&display=swap"
        try:
            css = fetch(css_url).decode("utf-8", "ignore")
        except Exception as e:
            print("CSS FAIL", family, e)
            rows.append((family, "-", "-", "CSS FAIL"))
            continue
        faces = re.findall(
            r"font-family:\s*'([^']+)'.*?font-weight:\s*(\d+).*?url\((https://[^)]+\.ttf)\)",
            css,
            re.S,
        )
        got = set()
        for fam, weight, url in faces:
            name = f"{family.replace(' ', '')}-{weight}.ttf"
            dest = OUT / name
            if not dest.exists():
                try:
                    dest.write_bytes(fetch(url, ua=False))
                except Exception as e:
                    print("DL FAIL", name, e)
                    continue
            got.add(weight)
            rows.append((family, weight, name, f"{dest.stat().st_size // 1024} KiB"))
        missing = [w for w in weights if str(w) not in got]
        if missing:
            print("missing weights", family, missing)
            rows.append((family, ",".join(map(str, missing)), "-", "MISSING"))
        # License text from google/fonts repo (best effort)
        lic = lic_dir / f"{slug(family)}-OFL.txt"
        if not lic.exists():
            for base in ("ofl", "apache"):
                try:
                    data = fetch(
                        f"https://github.com/google/fonts/raw/main/{base}/{slug(family)}/OFL.txt",
                        ua=False,
                    )
                    lic.write_bytes(data)
                    break
                except Exception:
                    continue
    lines = [
        "# Font bawaan LetterLabs (kurasi katalog Aksorn3D)",
        "",
        "Semua berkas di folder ini adalah font **OFL** (SIL Open Font License 1.1)",
        "dari Google Fonts — keluarga yang sama dengan katalog Aksorn3D",
        "(kecuali Neon 3D custom mereka; lihat TODO di bawah).",
        "Teks lisensi per family ada di `licenses/`.",
        "",
        "| Family | Weight | File | Ukuran |",
        "|---|---|---|---|",
    ]
    for fam, w, name, size in rows:
        lines.append(f"| {fam} | {w} | {name} | {size} |")
    lines += [
        "",
        "## TODO riset font",
        "- **Neon 3D** (custom Aksorn3D, script neon EN-only, 11 bobot + outline):",
        "  cari padanan OFL setara (script neon display) — belum dikurasi.",
        "- Bobot selain yang terdaftar di atas dapat ditambah mengikuti",
        "  dropdown Aksorn3D (mayoritas hanya memakai cut Bold).",
        "- Font user (.ttf/.otf) diimpor saat runtime, tidak dibundle.",
        "",
    ]
    (OUT / "FONTS.md").write_text("\n".join(lines), encoding="utf-8")
    print("manifest rows:", len(rows))
    print("done ->", OUT)


if __name__ == "__main__":
    main()
