# Build LetterLabs Studio di Windows (Tauri → .exe)

Prasyarat: Node 20+ · Rust (rustup) · WebView2 (umumnya sudah bawaan Windows 11)

```powershell
cd apps\studio
npm install
npm run tauri icon src-tauri\icons\icon.png   # bila ikon berubah
npm run tauri build                            # hasil: src-tauri\target\release\bundle\nsis\
```

Dev (browser):
```powershell
npm run dev   # http://localhost:5173
```

Catatan: build Tauri dilakukan di Windows (target NSIS .exe).
Di WSL hanya frontend + core yang diverifikasi.
