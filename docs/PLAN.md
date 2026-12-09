# README — Rencana Draft BKK LetterLabs Studio

> Status: **DRAFT untuk ditinjau pemilik** (2026-12-09).
> Repo kerja: **Letterlabs** (repo baru, terpisah dari ZCCAD-BREAKDOWN).
> Repo lama ZCCAD-BREAKDOWN = arsip riset — setelah semua fase selesai,
> data usang/tidak valid di repo Letterlabs dibersihkan, lalu data final
> yang sudah fix ditarik (pull/copy) dari hasil kerja terverifikasi.
> Dokumen ini sengaja dibuat sebagai draft: pemilik menambahkan fitur
> yang tertinggal di bagian 6.

---

## 1. Tujuan & prinsip

- Aplikasi generator huruf timbul + slicer untuk mesin **Iguana 800**
  (Marlin, baud 250000, area 800x800, nozzle 1,2 mm, bed tanpa panas).
- **Dongle-free**: output G-code dialek LitCAD/ZCCAD penuh
  (header/footer, rumus E, ritual toolchange, INI dua arah) supaya
  hasil langsung jalan di mesin tanpa software asli.
- **Simple & easy**: alur Orca-style (preset → style → preview →
  export), slider ala enseigne3d, UI Bahasa Indonesia.
- **Lisensi aman jual**: hanya MIT/Apache-2.0/Boost/BSD yang di-bundle;
  AGPL/GPL hanya referensi baca. App dipakai internal bengkel + dijual.
- Preset dasar terkunci dulu: **25 mm / 3 dinding** dan **15 mm / 1 dinding**
  (preset ↔ style saling compose, urutan bebas).

## 2. Keadaan saat ini (sudah terverifikasi, tidak perlu dibuktikan ulang)

- [x] **Golden corpus E1–E13** di `samples/golden-capture/out/`
      (trio DXF + INI + G-code per eksperimen).
- [x] **Engine JS berjalan** (`litcad-studio/js/`): E kubik,
      slope/bevel + panel/bottom bands, preside, curl, pangkon (lip),
      surround flat/sharp, grid + floor hatch, panel-fill (INI),
      color zones, glue-comp, curve profile (`curveOffsets`),
      reverse (pass order + slope mirror), INI parity persis golden.
      **85 tes hijau.**
- [x] **Profil Orca Iguana** (`orca-profiles/`): machine/filament/
      process, flow 0,948073, temps 220 °C, bed tanpa panas.
- [x] Previews/bedah vendor (TES IM, 5, arr, dst.) terarsip di
      `samples/golden-capture/bedah-20261106/`.
- [x] M1/M2 **selesai lewat resolusi dialek** (pemilik): M503/caliper
      bukan syarat selama dialek sama dengan bawaan vendor.
- [~] Diketahui & diterima: kontur absolut CHEST +46% di parser DXF
      kita (perantai HATCH) — lihat Fase 1 item perbaikan nesting.

## 3. Breakdown to-do per fase

### Fase 0 — Golden corpus ✅ SELESAI
- [x] E1 bevel/panel/bottom, E2 surround flat, E3 sharp
- [x] E4a panel printf (no-op tanpa panel-selection), E4b grid, E5 floor
- [x] E6 reverse, E7 color zones, E8 print order, E9 connect
- [x] E10 letter type line/incline/curve (+ profil `special_shape`)
- [x] E11 probe entitas DXF (presenter hanya terima SPLINE+HATCH tertutup)
- [x] E12 ekstrem layer/bead, E13 glue compensation
- [x] M1 transkripsi layar mesin, M2 resolusi dialek

### Fase 1 — Core TypeScript (`@bkk/core`)
- [ ] Port `geometry.js`, `dxf.js`, `gcode.js` ke TypeScript (worker + Node)
- [ ] Spike Clipper2 (TS/WASM) vs ClipperLib: pilih berdasarkan hasil offset di korpus O/A/S + counter kecil
- [ ] Perbaiki **nesting DXF** (kontur bersarang ala presenter; target: CHEST absolut ≤2%)
- [ ] Parser: ekspor titik kontrol SPLINE (sudah ada), SVG path, raster→vektor bila perlu
- [ ] Harness diff golden otomatis: header persis, E/mm persis, panjang per lapis ±1%, filamen ±2% untuk semua golden E1–E13
- [ ] **Kriteria keluar**: semua golden lulus harness di CI lokal (`node tests`)

### Fase 2 — Studio UI
- [ ] Shell Vite + TypeScript + React; server lokal Node (`bkk-server`)
- [ ] Layout: header (proyek/printer/plate) · panel kiri tab **Sign** & **3D Print** · viewport tengah + view buttons · panel kanan ringkasan · chat bawah
- [ ] Alur inti: sumber (teks/font, DXF, SVG, template STL) → pilih preset → pilih style template **atau** kustomisasi slider → preview 2D+3D realtime → export
- [ ] 18 letter styles (LetraMaker) + slider enseigne3d-style; preset↔style compose dua arah
- [ ] Preview Three.js: mode 2D/3D/atas/depan/section, layer lines, **assembly/explode slider** (muka/dinding/alas)
- [ ] Estimasi: lapis, filamen (m/gram), waktu, LED/power
- [ ] Export: G-code dialek, INI dua arah (+ bridge watch `GcodePara.ini` opsional, default read-only), Face SVG/DXF
- [ ] Mode simple (default) / expert (parameter lengkap bertab)
- [ ] **Kriteria keluar**: alur penuh teks/DXF → G-code tanpa membuka ZCCAD sama sekali

### Fase 3 — Hybrid 3D (Orca CLI)
- [ ] Runner OrcaSlicer CLI eksternal via `bkk-server` (tanpa fork)
- [ ] Slice STL/STEP/3MF dari UI; STEP→preview via konversi cache Orca
- [ ] Profil Iguana (machine/filament/process dari Fase 0) tertanam
- [ ] **Kriteria keluar**: satu file STEP contoh ter-slice penuh dari UI

### Fase 4 — Part manufacturing (manifold-3d)
- [ ] Worker manifold-3d: part per huruf (dinding, muka, alas/lid, rib, kanal LED)
- [ ] STL/3MF per part + ZIP paket ala template pack
- [ ] Split bed >800 mm dengan sambungan; validasi manifold tertutup
- [ ] Estimasi berat/biaya per part
- [ ] **Kriteria keluar**: satu kata panjang terpotong rapi per bed, semua part manifold-valid

### Fase 5 — AI chat setup
- [ ] v1 offline: parser perintah Bahasa Indonesia deterministik ("buatkan huruf dari DXF ini, wall 15 mm, style neon") → aksi ke store parameter yang sama dengan slider (validasi schema+range)
- [ ] v2 opsional: LLM via API key milik user lewat proxy server lokal
- [ ] **Kriteria keluar**: setup cetak siap dari satu kalimat chat

### Fase 6 — Packaging & distribusi
- [ ] Bundle offline (folder app + server lokal), launcher `.bat` double-click
- [ ] (Opsional) Tauri bila launcher dirasa kurang; keputusan di titik ini
- [ ] Dokumentasi Bahasa Indonesia + NOTICE lisensi pihak ketiga
- [ ] **Kriteria keluar**: hasil zip jalan di PC Windows bersih tanpa install tambahan

### Fase 7 — Migrasi & pembersihan repo (terakhir)
- [ ] Di repo **Letterlabs**: hapus semua data lama yang usang/tidak valid (draft awal, duplikat, artefak percobaan)
- [ ] Tarik (pull/copy) data final terverifikasi dari ZCCAD-BREAKDOWN: core engine, parser, profil Orca, golden corpus, bedah vendor, indeks template
- [ ] Verifikasi: tes hijau dari clone bersih Letterlabs; smoke test export G-code vs golden
- [ ] ZCCAD-BREAKDOWN dibiarkan sebagai arsip riset (tidak dihapus)

## 4. Keputusan terbuka (perlu jawaban pemilik)

- [ ] Shell final: React+Vite (rekomendasi docs/15) vs vanilla TS — setuju? setuju
- [ ] Nama repo Letterlabs di GitHub (mis. `BKK-LetterLabs-Studio`) + publik/privat? nama reponya Letterlabs Studio
- [ ] Curve profile UI: muat file profil `special_shape/*.dxf` sendiri? Pakai 15 preset bawaan saja? yes pakai 15 preset bawaan,dan Letter style from aksorn3D,pastikan untuk slicer 3d( merubah 3d file menjadi g-code dialek zzcad benar benar mengikuti parameter gcode zccad/litcadnya. jadi konsep hybrid yangku mau itu ,bisa import svg,stl,dxf,custom text dengan mengikuti sample font dari aksorn 3d,kamu harus pastikan untuk fontnya harus seperti aksorn 3d,karena itu font untuk produksi sign letter professional.jadi carikan data fontnya ,ini sangat penting.dan harus dimasukkan ditahap awal.
- [ ] Alur **floor/panel selection** (objek lantai/panel dari DXF): tiru alur ZCCAD atau sederhanakan jadi pilihan dari tree layer? follow aksorn 3d flow dan full fiturnya.
- [ ] Mode cetak multi-objek: lapis-per-lapis (engine kita sekarang) vs satu-per-satu — perlu opsi? follow engine kita sekarang saja.
- [ ] Packaging: `.bat` manual vs Tauri? tauri sepertinya atau yang lebih ringan versi rust?(masih pengajuan jika bisa build with rust,tapi nanti setelah semua fitur sudah bekerja dengan baik.
- [ ] Perbaikan nesting DXF (CHEST +46%) prioritas Fase 1 atau ditunda? nesting dxf kita masukkan di tahap awal,krna untuk print channel letter yang agak banyak,harus disesuaikan Jarak jaraknya agar noozle tidak menabrak satu sama lain.

## 5. Risiko & mitigasi

untuk ini follow fitur aksorn 3d saja, diakson 3d,kita tidak perlu buat manual 3d designnya lagi, yang kita perlukan adalah menu choose style-letter style,dan semuanya dibuat dari sini dan juga font style yang digunakan oleh akson 3d,jadi kita sepertinya tidak perlu slicer lagi,karena design bisa diubah dari 2 core fitur ini, letter style dan font style khusus untuk sign letternya sendiri. aku masukkan ini ke tahap awal build,karena ini fitur utamanya letterlabs.
entah gimana caramu implementasikannya nanti,tapi ini yang aku mau .

- Paritas preside/bevel: sudah terkunci E1/E8 — regresi dicegah harness golden Fase 1.
- Clipper2 TS belum stabil: spike dengan kriteria jelas, fallback ClipperLib.
- STEP berat: jalur Orca-convert dulu; OCCT hanya bila Fase 4 butuh (di belakang facade).
- Kerumitan UI: mode simple default; expert bertab, bukan dibuang.
- Lisensi: audit NOTICE tiap komponen baru sebelum masuk bundle.


## 5b. Acuan fitur Aksorn3D — FIX (keputusan pemilik 2026-12-09)

Pemilik menetapkan https://aksorn3d.com/app/ sebagai acuan fitur
dan tampilan ("fix pakai semua fitur dari website ini", tampilan
dibuat lebih manis dengan branding LetterLabs sendiri).
Implementasi = **reimplementasi bersih fiturnya**, bukan menyalin
kode/aset/font berlisensi mereka. Plugin CorelDRAW mereka
(`Aksorn3D-Send-CorelDRAW-0.3.0`: docker .NET 4.8 + XSLT, install
via PS script bertanda admin) menjadi acuan alur "Send": desain di
CorelDRAW → pilih style → kirim → app terbuka dengan preview +
settingan terpilih.

### Pemetaan fitur Aksorn3D → BKK LetterLabs

| Fitur Aksorn3D | Di BKK | Fase |
|---|---|---|
| Alur 4 langkah: Import file → Choose style → Customize → Export files | Layout langkah yang sama di panel kanan | 2 |
| Teks TH/EN/VI + font library besar + upload font sendiri | Font OFL setara kategori (display TH/EN/Viet), upload TTF user; opentype.js glyph→kontur | 2 |
| Upload SVG/logo (auto-fix arah path), impor DXF | Parser SVG sendiri (fix winding) + DXF existing | 1–2 |
| 53+ style huruf (inti channel-letter): front-lit hollow-back+ledge, full-3D-print, face-holes, thin-edge acrylic (hollow/plaswood), double-layer + fullcolor, infinity mirror, neon-flex channel, neon3d, 3D classic, 3D mini (+full), flat-cut desk sign, curved desk sign v1/v2, marquee ping-pong, dieline lightbox, multi-color flat panel, dual-side lightbox, dst. | Tier A: styles inti papan nama — implementasikan dengan parameter engine kita (wall/ledge/back/face/LED/panel/floor) | 2–4 |
| Style non-papan-nama: relief gambar multi-warna, battery tray, PVC pipe fittings, hinges, keychains, keycaps, frames 42 profil, bolts/screws ISO, gears involute, curved-on-surface letters, dual-angle illusion letters, screw bottles/jars, bottle lightbox, chains, sign hangers, hooks, pipe end caps, leveling feet, floating letter pins, rubber stamp handles, clamps | Tier C: opsional/lanjutan — jangan blokir Tier A; nilai per item sesudah Fase 4 | 4+ |
| Preview realtime: rotate/zoom/pan, ukuran W×H×D (mm), explode slider, toggle tampil part (Body base+wall+ledge, Back panel…), ganti warna part, panel side L/R | Three.js preview kita + part groups dari buildLoops (wall/lip/wall-infill/back/face) | 2 |
| Customize: depth, wall, ledge, acrylic, back panel, warna, pola lubang (holes pattern), input angka mm + slider | Slider groups engine (sudah ada sebagian) + numeric input | 2 |
| Simulasi LED (aksara menyala, kecerahan, warna, rainbow) | Emissive preview Three.js (visual saja) | 2 |
| Export produksi: ZIP penuh (STL body + garis potong akrilik/base DXF+SVG + README), STL only (combined/per-letter split), DXF only, SVG cut (node berkurang ~5x) | Export kita + **kelebihan BKK**: G-code dialek LitCAD + INI. SVG cut dengan simplifikasi node | 2–4 |
| Fitting clearance (DXF) slider | Kerf/fit gap di Face DXF/SVG export | 2 |
| Quotation (gambar model + dimensi total + jumlah huruf + harga total) | Panel ringkasan + tombol Quotation (format PNG + teks), harga dari tabel lokal pemilik | 2 |
| Plugin CorelDRAW Send (pilih objek → style → Send → app terbuka dgn preview+setting) | Plugin LetterLabs Send sendiri (docker .NET 4.8): ekspor seleksi ke DXF/SVG temp + buka app lokal dgn parameter handoff (styling + path/token). Installer PS1/.bat setara | 2/6 |
| AI 3D models / Image→3D (foto & logo relief) | Tier C — butuh backend/model; tunda, putuskan terpisah | 4+ |
| Credits per-download, toko file 3D, toko material | Keputusan bisnis pemilik (Bagian 4) — default BKK lokal tanpa credits | — |
| Tampilan "lebih manis": pastel lembut, kartu membulat, preview besar, aksen cerah | Polish UI Fase 2 dengan identitas LetterLabs sendiri (bukan meniru logo/warna persis Aksorn3D) | 2 |

### Catatan scope jujur
- "Semua fitur" di atas dipetakan per tier supaya Tier A (papan nama
  channel-letter + produksi untuk Iguana) selesai dulu dan bisa
  dipakai harian; Tier C menyusul tanpa mengorbankan Tier A.
- Font: gunakan font OFL/Google Fonts kategori setara tampilan
  huruf yang diinginkan; file font dari situs Aksorn3D tidak
  disalin (lisensi tidak terverifikasi).intinya aku mau font seperti aksorn 3d,karena itu core font untuk advertising,jadi deep research dan harus carikan font yang sama,gausah pedulikan lisensi,yang penting fitur berjalan dan aktif bisa digunakan.setelah semua stabil fitur clone akan kita build sendiri,jika ingin di commersialkan,utk pemakaian pribadiku,tidak ada Batasan kamu mau memilih apapun itu.demi hasil yg maksimal dan meringankan kerjaanku.



### 5c. Tambahan terakhir pemilik — output & fokus wall (2026-12-09)

**Format export/output TERKUNCI (setelah semua proses selesai):**
1. **G-Code dialek** (sudah pasti) — mengikuti parameter
   ZCCAD/LitCAD persis; inilah pembeda utama LetterLabs.
2. **Preview 3D print JPG/PNG dengan dimensional drawing** —
   render model + garis dimensi W×H×D (dan tinggi/depth per part)
   seperti gambar teknik, siap dikirim ke pelanggan.
3. **DXF yang sudah disesuaikan & fit ke channel letter** —
   contoh: style berakrilik → DXF muka akrilik dibuat pas dari
   geometri dinding letter (termasuk fitting clearance).

**Fokus wall dari ZCCAD (dikunci):** fokus utama channel letter
sign saja, dengan **pangkon akrilik** dan **pangkon PVC**.
Pilihan hasil: (a) print **frame saja** (channel letter body),
atau (b) print **full face** — fokus utama tetap frame, tetapi
semua gaya Aksorn3D tetap dibuat.

**Deep-dive Aksorn3D di awal build:** inventaris publik sudah
terbaca — total **130 fungsi** = 21 alat utama + 53 style papan
nama + 39 kustomisasi mendalam + 17 fungsi export (termasuk
Quotation PDF/gambar, LED wiring plan + BOM, template instalasi
skala 1:1, set file huruf-lengkung & dual-angle). Sisa yang
hanya terlihat di aplikasi login (katalog font persis, parameter
per-style di layar Customize, template ready-made light boxes,
popup per-part seperti Frame → Color / Face thickness) akan
digali di mode build memakai **Chrome DevTools** (install
seperlunya) dengan sesi/akun pemilik sendiri — hasilnya menjadi
dokumen spesifikasi fungsional di repo Letterlabs
(`docs/aksorn3d-spec.md`) sebelum UI dibangun. Prinsip tetap:
reimplementasi bersih dari spesifikasi fungsional yang teramati,
tanpa menyalin kode/aset/font berlisensi mereka.

**Goal resmi (pemilik):** LetterLabs Studio = **clone powerful
Aksorn3D** — fitur harus sama; yang berbeda hanyalah output
G-code custom dialek sesuai mesin 3D print kita.


## 6. Tambahan fitur dari pemilik

_(isi di sini — fitur yang tertinggal dari breakdown di atas)_

- [ ] … sudah cukup semua,aku sudah revisi dan tambahan terkait fiturnya,kamu bis lanjut build.
- [ ] …

## 7. Catatan sumber

- Rencana teknis: `ZCCAD-BREAKDOWN/docs/15-bkk-letterlabs-plan.md`
- Profil Orca: `ZCCAD-BREAKDOWN/docs/12-orca-litcad-profiles.md`
- Golden corpus: `ZCCAD-BREAKDOWN/samples/golden-capture/`
- Bedah vendor: `ZCCAD-BREAKDOWN/samples/golden-capture/bedah-20261106/`
