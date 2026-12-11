# LetterLabs Send - installer docker CorelDRAW (Windows, X7+)
# Jalankan Install.bat (build + install) atau script ini sebagai admin.
$ErrorActionPreference = 'Stop'
$Name = 'LetterLabsSend'
$SrcRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$Src = Join-Path $SrcRoot 'payload\LetterLabsSend'

Write-Host ''
Write-Host '  LetterLabs Send - CorelDRAW docker installer'
Write-Host '  -------------------------------------------'

$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Host '  Add-on dipasang di Program Files - meminta izin Administrator...'
    $again = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
    Start-Process powershell.exe -Verb RunAs -ArgumentList $again -Wait
    return
}

$net = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full' -ErrorAction SilentlyContinue).Release
if (-not $net -or $net -lt 528040) {
    Start-Process 'https://dotnet.microsoft.com/download/dotnet-framework/net48'
    throw 'Install .NET Framework 4.8 dulu, restart, lalu jalankan lagi.'
}

foreach ($file in @("$Name.dll", 'AppUI.xslt', 'UserUI.xslt')) {
    if (-not (Test-Path (Join-Path $Src $file))) {
        throw "Paket belum dibangun: $file tidak ada di $Src. Jalankan build-windows.ps1 dulu."
    }
}

$folders = New-Object System.Collections.Generic.List[string]
foreach ($root in @($env:ProgramFiles, ${env:ProgramFiles(x86)})) {
    if (-not $root) { continue }
    foreach ($suite in (Get-ChildItem (Join-Path $root 'Corel') -ErrorAction SilentlyContinue | Where-Object { $_.PSIsContainer })) {
        foreach ($sub in @('Programs64', 'Programs')) {
            $dir = Join-Path $suite.FullName $sub
            $exe = Join-Path $dir 'CorelDRW.exe'
            if ((Test-Path $exe) -and ((Get-Item $exe).VersionInfo.FileMajorPart -ge 17)) {
                $full = (Resolve-Path $dir).Path
                if (-not $folders.Contains($full)) { $folders.Add($full) }
            }
        }
    }
}
if ($folders.Count -eq 0) { throw 'CorelDRAW X7 atau lebih baru tidak ditemukan.' }

while (Get-Process CorelDRW -ErrorAction SilentlyContinue) {
    Write-Host '  CorelDRAW terbuka. Simpan pekerjaan, tutup CorelDRAW, lalu Enter (Q = batal)'
    if ((Read-Host '  ') -match '^\s*[qQ]') { throw 'Dibatalkan.' }
}

foreach ($folder in $folders) {
    $dest = Join-Path $folder ('Addons\' + $Name)
    New-Item -ItemType Directory -Force -Path $dest | Out-Null
    foreach ($file in @("$Name.dll", 'AppUI.xslt', 'UserUI.xslt')) {
        Copy-Item (Join-Path $Src $file) $dest -Force
    }
    if (Get-Command Unblock-File -ErrorAction SilentlyContinue) {
        Get-ChildItem $dest | Unblock-File -ErrorAction SilentlyContinue
    }
    $marker = Join-Path $dest 'CorelDRW.addon'
    if (-not (Test-Path $marker)) { New-Item -ItemType File -Path $marker | Out-Null }
    Write-Host "  [OK] $dest" -ForegroundColor Green
}

Write-Host ''
Write-Host '  [OK] LetterLabs Send terpasang.' -ForegroundColor Green
Write-Host '  Buka CorelDRAW -> Window > Dockers > LetterLabs Send'
Write-Host '  Pilih objek/teks -> pilih style -> Kirim seleksi ke Studio.'
Write-Host ''
