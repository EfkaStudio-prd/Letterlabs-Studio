# LetterLabs Studio — paused draft (2026-12-12)

Status: **parked, not abandoned**. The working tree was clean and pushed before the pause.

- Latest commit: `e93ed24` — Fase 2: plugin LetterLabs Send (WPF docker) + handoff DXF otomatis ke Studio.
- Core tests: **86/86 green**.
- Studio build: `npm run build` in `apps/studio` passes.

## What works now

1. Core TypeScript port of the Aksorn3D pipeline (import → style → customize → export).
2. Studio shell, Three.js live preview, text→outline, chat, ZIP export.
3. DXF nesting fix.
4. 29 OFL fonts.
5. CorelDRAW WPF docker `LetterLabs Send`:
   - Loaded by CorelDRAW through `wpfhost`; the Application object is injected into
     `LetterLabsSend(object application)`.
   - Exports the selection directly as DXF (`cdrDXF = 1296`, selection only).
   - Writes `%TEMP%\LetterLabsSend\job.dxf`, then opens
     `http://localhost:5173/?handoff=1&style=<id>&lang=id`.
   - Verified end-to-end from the real docker: 194 KB DXF, Studio auto-loaded it,
     reported the true size (159.2 × 18.8 mm in the test), style active, no console errors.
6. Dev and production handoff endpoints:
   - Dev: `http://localhost:5173/handoff/job.dxf` (Vite middleware).
   - Production: `http://localhost:4173/handoff/job.dxf` (`server.mjs`).

## How to resume

```bash
cd apps/studio
npm install
npm run dev        # http://localhost:5173/
npm run build
npm start          # http://localhost:4173/
```

Core tests:

```bash
cd packages/core
npm test
```

CorelDRAW plugin (Windows):

```powershell
# from the repository root on Windows
cd plugins\coreldraw-send
.\build-windows.ps1
.\install-coreldraw.ps1   # needs elevation for Program Files
```

Then in CorelDRAW: **Window → Dockers → LetterLabs Send**. Select artwork and click
**Kirim seleksi ke Studio**.

## Remaining work (Fase 2/3)

- Per-style parameter schemas (53 Aksorn styles; only a subset is mapped today).
- Complete export ZIP: LitCAD-dialect G-code, dimensional preview PNG/JPG,
  fitted DXF per style.
- SVG import, golden harness, Orca integration, manifold parts, AI chat.
- Tauri/Rust packaging after the feature set is stable.
- Only after all phases: clean stale Letterlabs data, then migrate verified data
  from ZCCAD-BREAKDOWN (archive commit `77e2853`).

## Notes for the next session

- The earlier CorelDRAW BEX64 crash came from a stale CorelDRAW process, not from the
  WPF control. Restart CorelDRAW cleanly before retesting the docker.
- `plugins/coreldraw-send/payload/`, `bin/`, `obj/` and `apps/studio/public/handoff/job.dxf`
  are intentionally git-ignored.
- The docker GUIDs and export API details are in the commit message and in the plugin
  source; do not copy code from the Aksorn DLL, only interop behaviour was studied.
