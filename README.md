# LetterLabs Studio

Generator huruf timbul 3D + eksport produksi untuk mesin **Iguana 800**
(Marlin, 250000 baud, area 800×800, nozzle 1,2 mm, bed tanpa panas).

LetterLabs adalah **clone powerful Aksorn3D** dari sisi fitur
(alur Import → Choose style → Customize → Export, preview realtime,
explode, simulasi LED, quotation, plugin CorelDRAW Send) — dengan satu
pembeda utama: **output G-code dialek LitCAD/ZCCAD penuh** yang langsung
jalan di mesin Iguana tanpa dongle.

## Output terkunci

1. **G-code dialek** (`.gcode` + `GcodePara.ini` dua arah)
2. **Preview 3D JPG/PNG dengan dimensional drawing**
3. **DXF fit channel letter** (muka akrilik / plaswood pas dari geometri dinding)

## Status

- [x] Fase 0 — Golden corpus E1–E13 + bedah vendor (arsip di ZCCAD-BREAKDOWN)
- [x] Core engine JS (`packages/core/`) — E kubik, slope, surround, grid/floor,
      color zones, glue-comp, curve profile, reverse, INI parity. **85 tes hijau.**
- [x] Spesifikasi fungsional Aksorn3D (`docs/aksorn3d-spec.md`, scrape publik + probe browser)
- [ ] Fase 1 — Port core ke TypeScript + harness golden + perbaikan nesting DXF
- [ ] Fase 2 — Studio UI lengkap (shell awal ada di `apps/studio/`)
- [ ] Fase 3–7 — Hybrid Orca, part manifold, AI chat, packaging Tauri/Rust, migrasi repo

Rencana lengkap: [`docs/PLAN.md`](docs/PLAN.md)

## Struktur repo

```
packages/core/     engine dialek (geometry, dxf, gcode) + tes golden
apps/studio/       aplikasi web (Vite + React + TS) — shell Fase 2
docs/              PLAN.md, aksorn3d-spec.md (inventaris Aksorn3D)
tools/             scrape_aksorn_public.py (scrape halaman publik Aksorn3D)
samples/           fixture tes (INI/ZCCAD golden, profil curve, sign.dxf)
```

## Menjalankan

```bash
# Tes core (85 assertion)
node packages/core/tests/run-tests.js

# Studio (dev)
cd apps/studio && npm install && npm run dev

# Scrape ulang spesifikasi publik Aksorn3D
python3 tools/scrape_aksorn_public.py
```

## Lisensi

Kode sendiri: MIT (lihat LICENSE saat ditambahkan). Dependensi pihak
ketiga hanya yang permisif (MIT/Apache-2.0/Boost/BSD) — ClipperLib
(Boost), opentype.js (MIT). Font bawaan wajib OFL; font custom user
diimpor dari file milik user sendiri.
