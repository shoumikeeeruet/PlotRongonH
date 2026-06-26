$ErrorActionPreference = "Stop"
$Root = Resolve-Path "$PSScriptRoot\.."
Set-Location "$Root\backend"
pip install -r requirements-dev.txt
python -m pytest -q
pyinstaller --clean --noconfirm control_engine.spec
Set-Location $Root
npm install
Set-Location "$Root\frontend"
npm install
npm run build
Set-Location $Root
npx electron-builder --win nsis --x64
Write-Host "Installer created in $Root\release" -ForegroundColor Green
