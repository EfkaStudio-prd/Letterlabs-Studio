# LetterLabs Send - installer docker CorelDRAW (Windows, X7+)
# Node/PS-compatible: PowerShell 5.1, requires admin (Program Files).
$ErrorActionPreference = 'Stop'
$Name = 'Aksorn3DSend'
$SrcRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$Src = Join-Path $SrcRoot $Name
Write-Host "`n  LetterLabs Send - CorelDRAW docker installer`n  --------------------------------------------------`n"

$uri = [System.Environment]::CurrentDirectory
$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Host '  Perlu izin Administrator untuk menyalin ke folder CorelDRAW... membuka ulang sebagai admin.'
    $again = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
    Start-Process powershell.exe -Verb RunAs -ArgumentList $again
    return
}

$net = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full').Release
if ($net -lt 528040) {
    Start-Process 'https://dotnet.microsoft.com/download/dotnet-framework/net48'
    throw 'Install .NET Framework 4.8 dulu, restart, lalu jalankan lagi.'
}

$folders = New-Object System.Collections.Generic.List[string]
foreach ($root in @($env:ProgramFiles, ${env:ProgramFiles(x86)})) {
    if (-not $root) { continue }
    foreach ($suite in (Get-ChildItem (Join-Path $root 'Corel') -ErrorAction SilentlyContinue | Where-Object { $_.PSIsContainer })) {
        foreach ($sub in @('Programs64','Programs')) {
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

foreach ($file in @("$Name.dll", 'AppUI.xslt', 'UserUI.xslt')) {
    if (-not (Test-Path (Join-Path $Src $file))) { throw "Paket tidak lengkap: $file tidak ada di $Src" }
}
foreach ($folder in $folders) {
    $dest = Join-Path $folder ('Addons\' + $Name)
    New-Item -ItemType Directory -Force -Path $dest | Out-Null
    foreach ($file in @("$Name.dll", 'AppUI.xslt', 'UserUI.xslt')) {
        Copy-Item (Join-Path $Src $file) $dest -Force
    }
    New-Item -Item -ItemType File -Path (Join-Path $dest 'CorelDRW.addon') -Force | Out-Null
    Write-Host "  [OK] $dest"
}
Write-Host "`n  [OK] LetterLabs Send terpasang. Buka CorelDRAW -> Window > Dockers > LetterLabs Send`n"
