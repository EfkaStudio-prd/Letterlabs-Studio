#!/usr/bin/env python3
"""Scrape PUBLIC Aksorn3D pages into docs/aksorn3d-spec.md.

Sources (no login): functions.html (130-function inventory),
how-to.html (lesson/style topics), arabic/en home pages, /app/
index (asset URLs). Logged-in app inventory (font catalog,
per-style parameters) is done later with Playwright + owner
session — see docs/aksorn3d-spec.md TODO section.

Usage: python3 tools/scrape_aksorn_public.py
"""
import re
import ssl
import sys
import urllib.request
from pathlib import Path

BASE = "https://aksorn3d.com"
UA = {"User-Agent": "Mozilla/5.0 LetterLabs research"}
CTX = ssl.create_default_context()


def fetch(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=40, context=CTX) as r:
        return r.read().decode("utf-8", "ignore")


def strip_tags(html):
    html = re.sub(r"<script.*?</script>|<style.*?</style>", " ", html, flags=re.S)
    txt = re.sub(r"<[^>]+>", "\n", html)
    lines = [ln.strip() for ln in txt.splitlines()]
    return [ln for ln in lines if ln]


def parse_functions_page(html):
    """Return {category: [(num, title, desc), ...]} from functions.html."""
    lines = strip_tags(html)
    cats = {}
    cur = None
    i = 0
    # category headers look like: "เครื่องมือหลัก21 ฟังก์ชั่น" / "...53 ฟังก์ชั่น"
    cat_re = re.compile(r"^(.+?)(\d+)\s*ฟังก์ชั่น\s*$")
    while i < len(lines):
        m = cat_re.match(lines[i])
        if m and len(lines[i]) < 80:
            cur = m.group(1).strip()
            cats.setdefault(cur, [])
            i += 1
            continue
        if cur and lines[i].isdigit() and i + 1 < len(lines):
            num = lines[i]
            title = lines[i + 1]
            desc = []
            j = i + 2
            while j < len(lines) and not (
                lines[j].startswith("เปิด") or lines[j].isdigit() or cat_re.match(lines[j])
            ):
                if lines[j].startswith("ดู") or lines[j].startswith("▶"):
                    break
                desc.append(lines[j])
                j += 1
            cats[cur].append((num, title, " ".join(desc)))
            i = j
            continue
        i += 1
    return cats


def main():
    out = []
    out.append("# Aksorn3D — Spesifikasi Fungsional (hasil scrape publik)\n")
    out.append("Sumber: halaman publik aksorn3d.com (functions.html, how-to.html, /app/ index), "
               "di-scrape oleh `tools/scrape_aksorn_public.py`. Reimplementasi bersih — "
               "dokumen ini hanya mencatat perilaku/fungsi yang teramati.\n")

    funcs_html = fetch(BASE + "/functions.html")
    cats = parse_functions_page(funcs_html)
    total = sum(len(v) for v in cats.values())
    out.append(f"## Inventaris fungsi ({total} fungsi terparse)\n")
    for name, items in cats.items():
        if not items:
            continue
        name = name.rstrip(" ·").strip()
        out.append(f"### {name} — {len(items)} fungsi\n")
        for num, title, desc in items:
            out.append(f"{num}. **{title}** — {desc}" if desc else f"{num}. **{title}**")
        out.append("")
    out.append("## Pelajaran how-to (judul topik)\n")
    try:
        howto = fetch(BASE + "/how-to.html")
        lines = strip_tags(howto)
        topics = []
        for idx, ln in enumerate(lines):
            if re.fullmatch(r"\d{2}", ln) and idx + 1 < len(lines):
                t = lines[idx + 1]
                if len(t) > 8 and not t.startswith("บทที่"):
                    topics.append(t)
        out.append(f"({len(topics)} topik terdeteksi)\n")
        for t in topics[:80]:
            out.append(f"- {t}")
        out.append("")
    except Exception as e:
        out.append(f"(how-to.html gagal dibaca: {e})\n")

    out.append("## Aset aplikasi web (/app/)\n")
    try:
        app_html = fetch(BASE + "/app/")
        assets = sorted(set(re.findall(r'(?:src|href)="([^"]+\.(?:js|css|webmanifest)[^"]*)"', app_html)))
        out.append("Asset yang direferensikan index:")
        for a in assets[:40]:
            out.append(f"- {a}")
        out.append("")
        # heel: main bundle usually largest; fetch first big JS and count kebab ids
        js_urls = [a for a in assets if a.endswith(".js")]
        out.append(f"Bundle JS terdeteksi: {len(js_urls)} (unduhan & analisis string dilakukan di tugas DevTools build-mode)\n")
    except Exception as e:
        out.append(f"(/app/ gagal dibaca: {e})\n")

    out.append("## TODO — inventaris sesi login (DevTools, mode build)\n")
    out.append("- Katalog font persis (nama family + lisensi tampak di UI)\n")
    out.append("- Parameter per-style di layar Customize (nama, satuan, range, default)\n")
    out.append("- Template ready-made light boxes (daftar + parameter)\n")
    out.append("- Popup per-part (Frame/Body/Back: warna, face thickness, dst.)\n")
    out.append("- Alur export per format (nama file, isi ZIP, struktur folder)\n")
    out.append("- Network/API routes yang dipanggil app saat preview/export (tanpa kredensial)\n")

    dest = Path(__file__).resolve().parent.parent / "docs" / "aksorn3d-spec.md"
    dest.write_text("\n".join(out) + "\n", encoding="utf-8")
    print("wrote", dest, "functions parsed:", total)
    for k, v in cats.items():
        print(" ", k, len(v))
    return 0


if __name__ == "__main__":
    sys.exit(main())
