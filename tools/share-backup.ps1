# share.ps1 から読み込む。Windows PowerShell 5.1 でも、隠しファイルや空のフォルダーを含めて控える。
function Get-ShareDirectory([string]$Path) {
  if ([string]::IsNullOrWhiteSpace($Path)) { throw '保存先と控え先に空のパスは使えません。' }
  $full = [IO.Path]::GetFullPath($ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Path))
  if ($full -eq [IO.Path]::GetPathRoot($full)) { throw 'ドライブ直下は指定できません。' }
  $dir = [IO.DirectoryInfo]::new($full)
  for ($p = $dir; $null -ne $p; $p = $p.Parent) {
    if ($p.Exists -and ($p.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
      throw '保存先と控え先にはリンクを経由しないパスを指定してください。'
    }
  }
  return $dir.FullName.TrimEnd('\')
}

function Test-SharePathOverlap([string]$Left, [string]$Right) {
  return ($Left + '\').StartsWith($Right + '\', [StringComparison]::OrdinalIgnoreCase) -or
         ($Right + '\').StartsWith($Left + '\', [StringComparison]::OrdinalIgnoreCase)
}

# 手動調整（data-local/dev-overrides。git 管理外）のファイルの数を、直下のフォルダーごとに数える（2026-12-30〜）。
# 共有用のサーバーはこのフォルダーを読むので、公開版の数値は「コミット + その時の手動調整」になる。
function Get-ShareOverrideCounts([string]$Directory) {
  $counts = @{}
  if (-not [IO.Directory]::Exists($Directory)) { return $counts }
  $root = [IO.Path]::GetFullPath($Directory).TrimEnd('\')
  foreach ($file in [IO.Directory]::EnumerateFiles($root, '*', [IO.SearchOption]::AllDirectories)) {
    $relative = $file.Substring($root.Length + 1)
    $slash = $relative.IndexOf('\')
    $group = if ($slash -lt 0) { '(直下)' } else { $relative.Substring(0, $slash) }
    $counts[$group] = 1 + [int]$counts[$group]
  }
  return $counts
}

# 版の印（例 `12-30 a1b2c3d`）。手動調整が入っている時は、後ろに「+件数」を付ける（例 `12-30 a1b2c3d+3`）。
function Get-ShareStamp([string]$Date, [string]$Commit, [int]$Overrides) {
  if ($Overrides -gt 0) { return "$Date $Commit+$Overrides" }
  return "$Date $Commit"
}

function Assert-ShareTreeSafe([IO.DirectoryInfo]$Source) {
  # Windows PowerShell の再帰削除が古い控えの中のリンクをたどらないようにする。
  foreach ($item in $Source.GetFileSystemInfos()) {
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'リンクを含むフォルダーです。' }
    if ($item -is [IO.DirectoryInfo]) { Assert-ShareTreeSafe $item }
  }
}

function Copy-ShareTree([IO.DirectoryInfo]$Source, [string]$Destination) {
  [void][IO.Directory]::CreateDirectory($Destination)
  foreach ($item in $Source.GetFileSystemInfos()) {
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'リンクはコピーできません。' }
    $target = [IO.Path]::Combine($Destination, $item.Name)
    if ($item -is [IO.DirectoryInfo]) {
      Copy-ShareTree $item $target
    } else {
      $item.CopyTo($target, $false) | Out-Null
    }
  }
}

function New-ShareBackup([string]$Data, [string]$Backups) {
  if (Test-SharePathOverlap $Data $Backups) { throw '保存先と控え先は互いに含まない別の場所にしてください。' }
  $name = 'rcg-' + (Get-Date -Format 'yyyyMMdd-HHmmss-fffffff') + '-' + [Guid]::NewGuid().ToString('N')
  $pending = [IO.Path]::Combine($Backups, "$name.pending")
  try {
    $source = [IO.Directory]::CreateDirectory($Data)
    Copy-ShareTree $source ([IO.Path]::Combine($pending, 'data'))
    [IO.File]::WriteAllText([IO.Path]::Combine($pending, 'source.txt'), $Data)
  } catch {
    # 例外のファイル名にはアカウント名が含まれる。
    throw 'セーブの控えに失敗しました。空き容量・権限・リンクの有無を確認してください。'
  }
  return $pending
}

function Complete-ShareBackup([string]$Pending, [string]$Data, [int]$Keep) {
  # 読み込みに成功した世代だけ確定。同じ保存先の控え以外は削除しない。
  $root = [IO.Directory]::GetParent($Pending)
  $final = [IO.Path]::Combine($root.FullName, [IO.Path]::GetFileNameWithoutExtension($Pending))
  try {
    [IO.Directory]::Move($Pending, $final)
    $previous = $root.GetDirectories('rcg-*') | Where-Object {
      $_.Name -cmatch '^rcg-\d{8}-\d{6}-\d{7}-[a-f0-9]{32}$' -and $_.FullName -ne $final -and
      -not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -and
      [IO.File]::Exists("$($_.FullName)\source.txt") -and [IO.File]::ReadAllText("$($_.FullName)\source.txt") -eq $Data
    } | Sort-Object Name -Descending
    foreach ($old in ($previous | Select-Object -Skip ($Keep - 1))) {
      $path = Get-ShareDirectory $old.FullName
      if ([IO.Path]::GetDirectoryName($path) -ne $root.FullName) { throw '控え先の外です。' }
      Assert-ShareTreeSafe $old
      Remove-Item -LiteralPath $path -Recurse -Force
    }
  } catch {
    throw '控えの確定または世代整理に失敗しました。控え先を確認してください。'
  }
  return [IO.Path]::Combine($final, 'data')
}
