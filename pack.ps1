$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

function Invoke-Checked {
    param(
        [Parameter(Mandatory)][string]$FilePath,
        [string[]]$Arguments = @()
    )
    & $FilePath @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "Command failed ($LASTEXITCODE): $FilePath $($Arguments -join ' ')"
    }
}

Invoke-Checked node @("--check", "src/policy.js")
Invoke-Checked node @("--check", "src/background.js")
Invoke-Checked node @("--check", "src/content.js")
Invoke-Checked node @("--check", "src/popup.js")
Invoke-Checked node @("--test", "tests/policy.test.js")

New-Item -ItemType Directory -Path "dist" -Force | Out-Null
$xpiPath = Join-Path $PSScriptRoot "dist\pagelock.xpi"
if (Test-Path $xpiPath) { Remove-Item -LiteralPath $xpiPath -Force }

$packScript = @"
import zipfile
from pathlib import Path

src_root = Path('src')
files = [
    'manifest.json', 'policy.js', 'background.js', 'content.js',
    'popup.html', 'popup.css', 'popup.js',
    'icons/icon-16.png', 'icons/icon-48.png', 'icons/icon-128.png',
]
with zipfile.ZipFile('dist/pagelock.xpi', 'w', zipfile.ZIP_DEFLATED) as zf:
    for fn in files:
        zf.write(src_root / fn, fn)
print('Ready: dist/pagelock.xpi')
"@

Invoke-Checked python @("-c", $packScript)
