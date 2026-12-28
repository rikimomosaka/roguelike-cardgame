# powershell -NoProfile -ExecutionPolicy Bypass -File tests\share-backup.ps1
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
. (Join-Path $repo 'tools\share-backup.ps1')

$temp = Get-ShareDirectory (Join-Path $repo 'tmp')
$testRoot = Join-Path $temp ("share-check-" + [Guid]::NewGuid().ToString('N'))
$data = Join-Path $testRoot 'test saves\.e2e-data'
$other = Join-Path $testRoot 'other\.e2e-data'
$copies = Join-Path $testRoot 'copies'
try {
  [void][IO.Directory]::CreateDirectory("$data\empty")
  [void][IO.Directory]::CreateDirectory("$copies\rcg-unrelated")
  $hidden = "$data\hidden.bin"
  [IO.File]::WriteAllText($hidden, 'first')
  [IO.File]::SetAttributes($hidden, [IO.FileAttributes]::Hidden)

  $first = Complete-ShareBackup (New-ShareBackup $data $copies) $data 2
  if (-not [IO.Directory]::Exists("$first\empty") -or [IO.File]::ReadAllText("$first\hidden.bin") -ne 'first') {
    throw '空のフォルダーか隠しファイルが控えにありません。'
  }
  $separate = Complete-ShareBackup (New-ShareBackup $other $copies) $other 1
  $second = Complete-ShareBackup (New-ShareBackup $data $copies) $data 2
  $pending = New-ShareBackup $data $copies
  if (-not [IO.Directory]::Exists($first)) { throw '検査が済む前に古い世代が消えました。' }
  $third = Complete-ShareBackup $pending $data 2
  if ([IO.Directory]::Exists($first)) { throw '世代数の上限を超えています。' }
  foreach ($path in @($second, $third, $separate, "$copies\rcg-unrelated")) {
    if (-not [IO.Directory]::Exists($path)) { throw '残すべきフォルダーが消えました。' }
  }

  foreach ($invalid in @($data, "$data\copies", $testRoot, "$hidden\copies")) {
    $failed = $false
    try { New-ShareBackup $data $invalid | Out-Null } catch { $failed = $true }
    if (-not $failed) { throw '重複したパスを受け付けました。' }
  }
  $failed = $false
  try { New-ShareBackup $other $hidden | Out-Null } catch { $failed = $true }
  if (-not $failed -or [IO.File]::ReadAllText($hidden) -ne 'first') { throw '控え先のファイルを保護できません。' }
  Write-Host '共有の控えと世代整理 OK'
} finally {
  if ([IO.Directory]::Exists($testRoot) -and [IO.Path]::GetDirectoryName((Get-ShareDirectory $testRoot)) -eq $temp) {
    Assert-ShareTreeSafe ([IO.DirectoryInfo]::new($testRoot))
    Remove-Item -LiteralPath $testRoot -Recurse -Force
  }
}
