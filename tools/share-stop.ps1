# 共有（tools/share.ps1）が残ってしまった時に、使っていたポートのプロセスと cloudflared を止める。
param([int]$ServerPort = 5450, [int]$ClientPort = 5451)
foreach ($port in @($ServerPort, $ClientPort)) {
  Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
    ForEach-Object { & taskkill /PID $_.OwningProcess /T /F 2>$null | Out-Null }
}
Get-Process cloudflared -ErrorAction SilentlyContinue | Stop-Process -Force
Write-Host '共有を停止しました。'
