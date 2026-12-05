param([string]$OutputDir)

$ErrorActionPreference = 'Stop'
$source = Split-Path -Parent $PSScriptRoot
$manifest = Get-Content -LiteralPath (Join-Path $source 'komari-theme.json') -Raw | ConvertFrom-Json
if (!$OutputDir) { $OutputDir = Join-Path $source 'release' }
$OutputDir = [IO.Path]::GetFullPath($OutputDir)
New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null
$packageName = "$($manifest.short)-$($manifest.version).zip"
$zip = Join-Path $OutputDir $packageName
$files = @('komari-theme.json','dist','preview.png','LICENSE','THIRD-PARTY.md','licenses') |
  ForEach-Object { Join-Path $source $_ }
foreach ($file in $files) {
  if (!(Test-Path -LiteralPath $file)) { throw "打包文件缺失：$file" }
}
Compress-Archive -LiteralPath $files -DestinationPath $zip -CompressionLevel Optimal -Force
$digest = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
[IO.File]::WriteAllText((Join-Path $OutputDir 'SHA256SUMS.txt'), "$digest  $packageName" + [char]10, [Text.UTF8Encoding]::new($false))
Write-Output "$packageName  $digest"
