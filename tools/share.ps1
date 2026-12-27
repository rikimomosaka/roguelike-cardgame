# ゲームを友達に URL で遊んでもらうための共有スクリプト（無料・Cloudflare Quick Tunnel）。
#
# 使い方（リポジトリ直下で。または tools\share.cmd をダブルクリック）:
#   powershell -ExecutionPolicy Bypass -File tools\share.ps1
#   powershell -ExecutionPolicy Bypass -File tools\share.ps1 -LocalOnly   # 公開せず自分の PC だけで確認
#   powershell -ExecutionPolicy Bypass -File tools\share.ps1 -NoBuild     # 前回のビルドをそのまま使う
#
# やること:
#   1. サーバーを「Share」環境でビルド・起動する（開発用の API は無効。データ管理画面で調整したデータは読む）。
#      友達のアカウント・セーブは src/Server/data-share/ に保存する（開発用の data-local とは別）。
#   2. クライアントを本番ビルドし、vite preview で出す（DEBUG ボタン・開発メニューは本番ビルドで消える）。
#   3. Cloudflare Quick Tunnel で https://〜.trycloudflare.com の URL を付ける（アカウント不要・無料）。
#      URL は起動するたびに変わる。表示された URL を友達に送る。
#   この窓を閉じるか Ctrl+C で、サーバー・クライアント・トンネルをまとめて止める（公開も終わる）。
param(
  [switch]$LocalOnly,
  [switch]$NoBuild,
  [int]$ServerPort = 5450,
  [int]$ClientPort = 5451
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Work = Join-Path $Root 'tmp\share'
$BinDir = Join-Path $PSScriptRoot 'share\bin'
$ServerOut = Join-Path $Work 'server'
# 4173 が配信中の src/Client/dist を消さない。build と preview はどちらも src/Client から実行。
$ClientOut = '../../tmp/share/client'
$Cloudflared = Join-Path $BinDir 'cloudflared.exe'
New-Item -ItemType Directory -Force -Path $Work, $BinDir | Out-Null

function Write-Step($text) { Write-Host "`n== $text" -ForegroundColor Cyan }

function Test-PortFree([int]$port) {
  [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port -notcontains $port
}

foreach ($port in @($ServerPort, $ClientPort)) {
  if (-not (Test-PortFree $port)) {
    throw "ポート $port が使用中です。前回の共有が残っていないか確認してください（tools\share-stop.ps1 で止められます）。"
  }
}

# --- cloudflared（初回だけ公式の GitHub リリースから取得。インストール不要の単体の実行ファイル） ---
if (-not $LocalOnly -and -not (Test-Path $Cloudflared)) {
  Write-Step 'cloudflared を取得しています（初回のみ）'
  $url = 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe'
  Invoke-WebRequest -Uri $url -OutFile $Cloudflared -UseBasicParsing
}

# --- ビルド ---
if (-not $NoBuild) {
  Write-Step 'サーバーをビルドしています'
  dotnet build (Join-Path $Root 'src\Server\Server.csproj') -c Release -o $ServerOut --nologo -v q -m:1
  if ($LASTEXITCODE -ne 0) { throw 'サーバーのビルドに失敗しました。' }

  Write-Step 'クライアントを本番ビルドしています'
  Push-Location (Join-Path $Root 'src\Client')
  try {
    npx vite build --logLevel warn --outDir $ClientOut --emptyOutDir
    if ($LASTEXITCODE -ne 0) { throw 'クライアントのビルドに失敗しました。' }
  } finally { Pop-Location }
}
if (-not (Test-Path (Join-Path $Work 'client\index.html')) -or -not (Test-Path (Join-Path $ServerOut 'Server.dll'))) {
  throw '共有用のビルドが見つかりません。-NoBuild を外して実行してください。'
}

$procs = @()
try {
  # --- サーバー（Share 環境） ---
  Write-Step "サーバーを起動しています（http://localhost:$ServerPort）"
  $serverLog = Join-Path $Work 'server.log'
  $procs += Start-Process -FilePath 'dotnet' -PassThru -WindowStyle Hidden `
    -WorkingDirectory (Join-Path $Root 'src\Server') `
    -RedirectStandardOutput $serverLog -RedirectStandardError (Join-Path $Work 'server.err.log') `
    -ArgumentList @((Join-Path $ServerOut 'Server.dll'), '--urls', "http://localhost:$ServerPort",
                    '--environment', 'Share', '--contentRoot', (Join-Path $Root 'src\Server'))

  # --- クライアント（本番ビルドを vite preview で。/api はサーバーへ中継） ---
  Write-Step "クライアントを起動しています（http://localhost:$ClientPort）"
  $env:VITE_API_TARGET = "http://localhost:$ServerPort"
  # cmd / npx を挟まず、終了時にこの preview だけを直接止められるようにする。
  $procs += Start-Process -FilePath 'node' -PassThru -WindowStyle Hidden `
    -WorkingDirectory (Join-Path $Root 'src\Client') `
    -RedirectStandardOutput (Join-Path $Work 'client.log') -RedirectStandardError (Join-Path $Work 'client.err.log') `
    -ArgumentList @('node_modules/vite/bin/vite.js', 'preview', '--outDir', $ClientOut, '--port', "$ClientPort", '--strictPort', '--host', '127.0.0.1')

  # 起動待ち
  $deadline = (Get-Date).AddSeconds(60)
  while ((Get-Date) -lt $deadline) {
    if ($procs[0].HasExited -or $procs[1].HasExited) { throw "共有プロセスが終了しました。$Work のログを確認してください。" }
    try {
      $characters = Invoke-RestMethod -Uri "http://127.0.0.1:$ClientPort/api/v1/catalog/characters" -UseBasicParsing -TimeoutSec 3
      break
    } catch { Start-Sleep -Milliseconds 800 }
  }
  if ((Get-Date) -ge $deadline) { throw "起動を確認できませんでした。$Work のログを確認してください。" }
  # 開発用の個別許可や別のサーバーの設定が混ざったら、トンネルを開く前に止める。
  $playable = @($characters.PSObject.Properties | Where-Object { -not $_.Value.hidden -and $_.Value.playable } | ForEach-Object { $_.Name })
  if (Compare-Object @('default', 'striker_shion', 'striker_cain') $playable -CaseSensitive) {
    throw "共有で選べるキャラがセラ・シオン・カインの3人と一致しません。Characters 設定を確認してください。"
  }
  Write-Host "ローカルで起動しました: http://localhost:$ClientPort" -ForegroundColor Green

  if ($LocalOnly) {
    Write-Host "`n-LocalOnly のため公開はしていません。確認が終わったら Enter で止めます。" -ForegroundColor Yellow
    [void](Read-Host)
    return
  }

  # --- トンネル ---
  Write-Step 'Cloudflare のトンネルを開いています'
  $tunnelLog = Join-Path $Work 'tunnel.log'
  # アカウント無しのトンネルは、Cloudflare 側が混んでいる・短い間に何度も開いた時に断られることがある
  # （ログに「status 429」）。少し待てば通るので、間を空けて何度かやり直す。サーバーとクライアントは動かしたまま。
  $publicUrl = $null
  $lastReason = ''
  $waitSeconds = @(0, 20, 40, 60)
  for ($attempt = 0; $attempt -lt $waitSeconds.Count -and -not $publicUrl; $attempt++) {
    if ($waitSeconds[$attempt] -gt 0) {
      Write-Host "トンネルを開けませんでした（$lastReason）。$($waitSeconds[$attempt]) 秒待ってやり直します（$($attempt + 1)/$($waitSeconds.Count) 回目）。" -ForegroundColor Yellow
      Start-Sleep -Seconds $waitSeconds[$attempt]
    }
    if (Test-Path $tunnelLog) { Remove-Item $tunnelLog -Force }
    $tunnel = Start-Process -FilePath $Cloudflared -PassThru -WindowStyle Hidden `
      -RedirectStandardError $tunnelLog -RedirectStandardOutput (Join-Path $Work 'tunnel.out.log') `
      -ArgumentList @('tunnel', '--no-autoupdate', '--url', "http://127.0.0.1:$ClientPort")
    $procs += $tunnel

    $deadline = (Get-Date).AddSeconds(60)
    while (-not $publicUrl -and (Get-Date) -lt $deadline) {
      Start-Sleep -Milliseconds 700
      if (Test-Path $tunnelLog) {
        $m = Select-String -Path $tunnelLog -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' -AllMatches -ErrorAction SilentlyContinue |
          Select-Object -First 1
        if ($m) { $publicUrl = $m.Matches[0].Value }
      }
      # URL が出る前に cloudflared が終わっていたら、60 秒待たずにやり直しへ進む。
      if (-not $publicUrl -and $tunnel.HasExited) { break }
    }
    if (-not $publicUrl) {
      if (-not $tunnel.HasExited) { Stop-Process -InputObject $tunnel }
      $logText = if (Test-Path $tunnelLog) { Get-Content $tunnelLog -Raw -ErrorAction SilentlyContinue } else { '' }
      $lastReason = if ($logText -match 'status 429') {
        'Cloudflare 側の回数制限・混雑（429）'
      } elseif ($logText) {
        ($logText.Trim() -split "`r?`n")[-1]
      } else {
        '応答なし'
      }
    }
  }
  if (-not $publicUrl) {
    throw "トンネルの URL を取得できませんでした（$lastReason）。Cloudflare 側の一時的な制限のことが多いので、数分おいてからもう一度実行してください。ログ: $tunnelLog"
  }
  Set-Content -Path (Join-Path $Work 'url.txt') -Value $publicUrl -Encoding UTF8

  Write-Host "`n===============================================" -ForegroundColor Green
  Write-Host " 共有 URL: $publicUrl" -ForegroundColor Green
  Write-Host "===============================================" -ForegroundColor Green
  Write-Host ' ・友達にはこの URL を送ってください（起動するたびに変わります）。'
  Write-Host ' ・送る前に、自分の端末でこの URL を開いて遊べることを確かめてください。'
  Write-Host ' ・公開をやめるときは、この窓で Enter を押すか、窓を閉じてください。'
  [void](Read-Host "`n公開中... Enter で終了")
}
finally {
  Write-Step '止めています'
  foreach ($p in $procs) {
    if ($p -and -not $p.HasExited) {
      Stop-Process -InputObject $p -ErrorAction Continue
    }
  }
  Remove-Item Env:VITE_API_TARGET -ErrorAction SilentlyContinue
  Write-Host '停止しました。' -ForegroundColor Yellow
}
