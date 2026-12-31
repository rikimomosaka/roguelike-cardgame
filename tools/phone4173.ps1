# Development phone preview (4173) ONLY - never for share/public.
#
# Why this script exists (2026-12-31 incident):
#   The layer-skip button and the tutorial voice MP3s are included only when
#   VITE_RCG_TUTORIAL_VOICE=1 is set at BUILD time, and the preview guard lets
#   POST /api/v1/debug/skip-act through only when the same flag is set at
#   PREVIEW start. A plain `npm run build` into src/Client/dist therefore
#   silently removes the button (and the voice) from 4173. Always update
#   4173 through this script instead of building by hand.
#
# Usage (from the repository root):
#   powershell -ExecutionPolicy Bypass -File tools\phone4173.ps1
#       Build + verify + copy into dist, then serve preview on 4173.
#       This is what the KarmicSummonerPhone4173 scheduled task runs
#       (via C:\Users\Metaverse\run-karmic-phone.ps1), so restarting the
#       task always serves a fresh, verified build.
#   powershell -ExecutionPolicy Bypass -File tools\phone4173.ps1 -UpdateOnly
#       Build + verify + copy into dist only. Use this for routine updates
#       while preview is already running: vite preview re-reads files, so
#       no restart is needed and there is no downtime. New files are copied
#       first and index.html last; old files are kept for open screens.
param(
  [switch]$UpdateOnly,
  [string]$HostAddress = '100.84.229.64',
  [ValidateRange(1,65535)][int]$Port = 4173
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Client = Join-Path $Root 'src\Client'
$Dist = Join-Path $Client 'dist'
$Stage = Join-Path $Root 'tmp\phone4173-stage'

# Required BOTH at build time (button + voice MP3s) and at preview start
# (guardPrivateApi lets POST /api/v1/debug/skip-act through on this
# non-share host only; admin/debug stay 404). NEVER set for share/public.
$env:VITE_RCG_TUTORIAL_VOICE = '1'

function Invoke-Npm([string[]]$NpmArgs) {
  # Native stderr (vite warnings) must not terminate the script when the
  # scheduled-task wrapper redirects all streams to a log file:
  # PowerShell 5 turns redirected native stderr into error records, and
  # $ErrorActionPreference='Stop' would abort the build on a warning.
  $prev = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    & npm @NpmArgs
    $code = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $prev
  }
  if ($code -ne 0) { throw "npm $($NpmArgs -join ' ') failed with exit code $code" }
}

function Assert-DevBuild([string]$Dir, [string]$Label) {
  $index = Join-Path $Dir 'index.html'
  if (-not (Test-Path $index)) { throw "$Label build has no index.html: $Dir" }
  $skip = Get-ChildItem $Dir -Recurse -File -Include *.js |
    Select-String -SimpleMatch 'skip-act' -List
  if (@($skip).Count -eq 0) {
    throw "$Label build has no 'skip-act' (layer-skip button missing). Was VITE_RCG_TUTORIAL_VOICE=1 set at build time?"
  }
  $mp3 = @(Get-ChildItem $Dir -Recurse -File -Filter *.mp3)
  if ($mp3.Count -eq 0) {
    throw "$Label build has no tutorial voice MP3s. Was VITE_RCG_TUTORIAL_VOICE=1 set at build time?"
  }
  Write-Host "$Label build OK: skip-act in $(@($skip).Count) file(s), voice MP3 x$($mp3.Count)"
}

Write-Host '== Building development phone build (voice + layer-skip) =='
Push-Location $Client
try {
  Invoke-Npm @('run','build','--','--outDir',$Stage,'--emptyOutDir')
} finally {
  Pop-Location
}
Assert-DevBuild $Stage 'Staged'

Write-Host '== Copying into dist (new files first, index.html last, old files kept) =='
New-Item -ItemType Directory -Force $Dist | Out-Null
$stageRoot = (Resolve-Path $Stage).Path
foreach ($file in Get-ChildItem $Stage -Recurse -File) {
  $rel = $file.FullName.Substring($stageRoot.Length).TrimStart('\')
  if ($rel -eq 'index.html') { continue }
  $dest = Join-Path $Dist $rel
  New-Item -ItemType Directory -Force (Split-Path -Parent $dest) | Out-Null
  Copy-Item $file.FullName $dest -Force
}
Copy-Item (Join-Path $Stage 'index.html') (Join-Path $Dist 'index.html') -Force
Assert-DevBuild $Dist 'Dist'

if ($UpdateOnly) {
  Write-Host 'UpdateOnly: dist refreshed. Running preview serves it without restart.'
  return
}

Write-Host "== Serving preview on http://${HostAddress}:${Port}/ =="
Push-Location $Client
try {
  Invoke-Npm @('run','preview','--','--host',$HostAddress,'--port',"$Port",'--strictPort')
} finally {
  Pop-Location
}
