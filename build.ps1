# Builds OpenWindow, then copies the programs onto PATH and into the Start menu.
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

cargo test --workspace
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

cargo build --release -p openboard-core --bin openboard
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

cargo build --release -p openwindow --bin openwindow
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$dist = Join-Path $PSScriptRoot "dist"
New-Item -ItemType Directory -Force -Path $dist | Out-Null
$gui = Join-Path $PSScriptRoot "target\release\openwindow.exe"
$cli = Join-Path $PSScriptRoot "target\release\openboard.exe"
Copy-Item $gui (Join-Path $dist "openwindow.exe") -Force
Copy-Item $cli (Join-Path $dist "openboard.exe") -Force

$cargoBin = Join-Path $env:USERPROFILE ".cargo\bin"
New-Item -ItemType Directory -Force -Path $cargoBin | Out-Null
Copy-Item $gui (Join-Path $cargoBin "openwindow.exe") -Force
Copy-Item $cli (Join-Path $cargoBin "openboard.exe") -Force

$start = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs"
$shell = New-Object -ComObject WScript.Shell
$link = $shell.CreateShortcut((Join-Path $start "OpenWindow.lnk"))
$link.TargetPath = Join-Path $cargoBin "openwindow.exe"
$link.WorkingDirectory = $cargoBin
$link.Description = "OpenWindow"
$link.Save()

Write-Host "OpenWindow is in the Start menu and on PATH: $cargoBin"
