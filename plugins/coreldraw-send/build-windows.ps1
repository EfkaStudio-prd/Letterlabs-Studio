# LetterLabs Send - build Windows (.NET Framework 4.8 WPF)
# Jalankan dari Windows PowerShell:  .\build-windows.ps1
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
Push-Location $root
try {
    Write-Host ''
    Write-Host '  LetterLabs Send - build' -ForegroundColor Cyan
    Write-Host '  -----------------------'
    dotnet build (Join-Path $root 'LetterLabsSend.csproj') -c Release
    if ($LASTEXITCODE -ne 0) { throw 'dotnet build gagal.' }

    $dll = Join-Path $root 'bin\Release\net48\LetterLabsSend.dll'
    if (-not (Test-Path $dll)) { throw "DLL tidak ditemukan: $dll" }

    $payload = Join-Path $root 'payload\LetterLabsSend'
    New-Item -ItemType Directory -Force -Path $payload | Out-Null
    Copy-Item $dll $payload -Force
    Copy-Item (Join-Path $root 'LetterLabsSend\AppUI.xslt') $payload -Force
    Copy-Item (Join-Path $root 'LetterLabsSend\UserUI.xslt') $payload -Force
    New-Item -ItemType File -Path (Join-Path $payload 'CorelDRW.addon') -Force | Out-Null

    Write-Host ''
    Write-Host "  [OK] Payload siap: $payload" -ForegroundColor Green
    Write-Host ''
}
finally {
    Pop-Location
}
