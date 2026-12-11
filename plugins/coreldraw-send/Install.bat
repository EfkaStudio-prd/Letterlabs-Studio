@echo off
setlocal
pushd "%~dp0"
echo.
echo   LetterLabs Send - build + install (CorelDRAW X7+)
echo   -------------------------------------------------
where dotnet >nul 2>nul
if errorlevel 1 (
  echo.
  echo   .NET SDK belum terpasang.
  echo   Install sekali:  winget install --id Microsoft.DotNet.SDK.8 -e
  echo.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0build-windows.ps1"
if errorlevel 1 (
  echo.
  echo   Build gagal. Periksa pesan di atas.
  pause
  popd
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-coreldraw.ps1"
echo.
echo   Selesai. Jika CorelDRAW sedang terbuka, tutup dulu lalu buka lagi.
echo.
pause
popd
