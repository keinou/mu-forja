# MU FORJA - publica o patch incremental (SHA-256) e o pacote base do client
# Uso:
#   powershell -ExecutionPolicy Bypass -File D:\dev\MuForjaLauncher\publish-patch.ps1
#   powershell -ExecutionPolicy Bypass -File D:\dev\MuForjaLauncher\publish-patch.ps1 -RebuildBasePack
[CmdletBinding()]
param(
  [string]$ClientDir = 'D:\dev\MuClient',
  [string]$PatchDir = 'D:\dev\MuPatchFiles',
  [string]$Version = '',
  [switch]$RebuildBasePack
)

$ErrorActionPreference = 'Stop'

function Get-Sha256([string]$Path) {
  return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}

function Add-PatchEntry([string]$RelativePath, [string]$SourcePath) {
  $rel = $RelativePath -replace '\\', '/'
  $dst = Join-Path $PatchDir ($rel -replace '/', '\')
  $dstDir = Split-Path -Parent $dst
  New-Item -ItemType Directory -Force -Path $dstDir | Out-Null
  if ((Resolve-Path -LiteralPath $SourcePath).Path -ne (Join-Path $PatchDir ($rel -replace '/', '\'))) {
    Copy-Item -LiteralPath $SourcePath -Destination $dst -Force
  }
  $hash = Get-Sha256 $dst
  $size = (Get-Item -LiteralPath $dst).Length
  Write-Host ("OK  {0}  {1} bytes  {2}" -f $rel, $size, $hash)
  return [ordered]@{
    path = $rel
    size = [int64]$size
    sha256 = $hash
  }
}

New-Item -ItemType Directory -Force -Path $PatchDir | Out-Null

$baseZip = Join-Path $PatchDir 'MuClient-Base.zip'
if ($RebuildBasePack -or -not (Test-Path -LiteralPath $baseZip)) {
  Write-Host 'Montando MuClient-Base.zip...'
  $stage = Join-Path $env:TEMP ('muforja-base-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Force -Path $stage | Out-Null
  try {
    foreach ($dir in @('Data', 'fonts', 'shaders')) {
      $srcDir = Join-Path $ClientDir $dir
      if (-not (Test-Path -LiteralPath $srcDir)) { throw "Pasta ausente: $srcDir" }
      Copy-Item -LiteralPath $srcDir -Destination (Join-Path $stage $dir) -Recurse -Force
    }

    $runtime = @(
      'MUnique.Client.Library.dll',
      'libcurl.dll',
      'libcrypto-3-x64.dll',
      'concrt140.dll',
      'vccorlib140.dll',
      'z.dll',
      'MuMainIcon.png',
      'release-version.txt'
    )
    Get-ChildItem -LiteralPath $ClientDir -File | Where-Object {
      $_.Name -like 'msvcp140*.dll' -or $_.Name -like 'vcruntime140*.dll'
    } | ForEach-Object { $runtime += $_.Name }

    foreach ($name in ($runtime | Select-Object -Unique)) {
      $src = Join-Path $ClientDir $name
      if (-not (Test-Path -LiteralPath $src)) { throw "Arquivo de runtime ausente: $src" }
      Copy-Item -LiteralPath $src -Destination (Join-Path $stage $name) -Force
    }

    Get-ChildItem -LiteralPath $stage -Recurse -File | Where-Object {
      $_.Extension -in '.log', '.bak' -or $_.Name -like '*.log' -or $_.Name -like '*.bak'
    } | Remove-Item -Force

    if (Test-Path -LiteralPath $baseZip) { Remove-Item -LiteralPath $baseZip -Force }
    Push-Location $stage
    try {
      & tar.exe -a -c -f $baseZip *
      if ($LASTEXITCODE -ne 0) { throw "tar falhou com código $LASTEXITCODE" }
    } finally {
      Pop-Location
    }
  } finally {
    if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
  }
  Write-Host ("Pacote base criado: {0} ({1} bytes)" -f $baseZip, (Get-Item -LiteralPath $baseZip).Length)
} else {
  Write-Host 'Reusando MuClient-Base.zip existente.'
}

$baseHash = Get-Sha256 $baseZip
$baseSize = (Get-Item -LiteralPath $baseZip).Length
$basePack = [ordered]@{
  path = 'MuClient-Base.zip'
  size = [int64]$baseSize
  sha256 = $baseHash
}

if ([string]::IsNullOrWhiteSpace($Version)) {
  $Version = Get-Date -Format 'yyyy.MM.dd.HHmm'
}

$entries = @()
$seen = @{}

function Push-Entry($entry) {
  $key = $entry.path.ToLowerInvariant()
  if ($seen.ContainsKey($key)) {
    for ($i = 0; $i -lt $script:entries.Count; $i++) {
      if ($script:entries[$i].path.ToLowerInvariant() -eq $key) {
        $script:entries[$i] = $entry
        return
      }
    }
  }
  $seen[$key] = $true
  $script:entries += $entry
}

$fixed = @(
  'Main.exe',
  'MUnique.Client.Library.dll',
  'config.ini'
)

$clientVerPatch = Join-Path $PatchDir 'client-version.txt'
[System.IO.File]::WriteAllText($clientVerPatch, $Version, (New-Object System.Text.UTF8Encoding $false))
if (Test-Path -LiteralPath $ClientDir) {
  [System.IO.File]::WriteAllText((Join-Path $ClientDir 'client-version.txt'), $Version, (New-Object System.Text.UTF8Encoding $false))
}
Push-Entry (Add-PatchEntry 'client-version.txt' $clientVerPatch)
foreach ($rel in $fixed) {
  $src = Join-Path $ClientDir ($rel -replace '/', '\')
  if (-not (Test-Path -LiteralPath $src)) { throw "Arquivo ausente no client: $src" }
  Push-Entry (Add-PatchEntry $rel $src)
}

$rmlRoot = Join-Path $ClientDir 'Data\Interface\RmlUi'
if (Test-Path -LiteralPath $rmlRoot) {
  Get-ChildItem -LiteralPath $rmlRoot -Recurse -File | Where-Object { $_.Extension -in '.rml', '.rcss' } | ForEach-Object {
    $rel = $_.FullName.Substring($ClientDir.Length).TrimStart('\') -replace '\\', '/'
    Push-Entry (Add-PatchEntry $rel $_.FullName)
  }
}

$overrides = Join-Path $PatchDir 'overrides'
if (Test-Path -LiteralPath $overrides) {
  Get-ChildItem -LiteralPath $overrides -Recurse -File | ForEach-Object {
    $rel = $_.FullName.Substring($overrides.Length).TrimStart('\') -replace '\\', '/'
    Push-Entry (Add-PatchEntry $rel $_.FullName)
  }
}

$launcherSrc = 'D:\dev\MuForjaLauncher\publish\MU-FORJA-Launcher.exe'
$launcherDst = Join-Path $PatchDir 'MU-FORJA-Launcher.exe'
if (Test-Path -LiteralPath $launcherSrc) {
  Copy-Item -LiteralPath $launcherSrc -Destination $launcherDst -Force
}
if (-not (Test-Path -LiteralPath $launcherDst)) { throw 'MU-FORJA-Launcher.exe não encontrado para publicar.' }
$launcher = [ordered]@{
  path = 'MU-FORJA-Launcher.exe'
  size = [int64](Get-Item -LiteralPath $launcherDst).Length
  sha256 = Get-Sha256 $launcherDst
}
Write-Host ("LAUNCHER {0} bytes {1}" -f $launcher.size, $launcher.sha256)

$manifestPath = Join-Path $PatchDir 'manifest.json'
if ([string]::IsNullOrWhiteSpace($Version)) {
  $Version = Get-Date -Format 'yyyy.MM.dd.HHmm'
}

$news = @(
  [ordered]@{
    title = 'Launcher MU FORJA'
    date = (Get-Date -Format 'dd/MM/yyyy')
    body = 'Baixe só o MU FORJA Launcher em uma pasta vazia e abra. Ele baixa o client inteiro, atualiza os arquivos que mudaram e também atualiza a si mesmo.'
  },
  [ordered]@{
    title = 'Janelas dentro do jogo'
    date = (Get-Date -Format 'dd/MM/yyyy')
    body = 'F8 abre o Bestiário e os mini-pets, F9 o Passe da Forja, F10 o VIP e F11 o Mercado. O visual segue as janelas nativas do MU.'
  },
  [ordered]@{
    title = 'Mini-mob companheiro'
    date = (Get-Date -Format 'dd/MM/yyyy')
    body = 'Ao equipar um pet no Bestiário, o mini-mob aparece em tamanho reduzido e acompanha o personagem, alternando entre andar e idle.'
  }
)

$manifest = [ordered]@{
  version = $Version
  publishedAt = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
  serverIp = '10.147.18.162'
  serverPort = 44406
  news = $news
  launcher = $launcher
  basePack = $basePack
  files = $entries
}

$json = $manifest | ConvertTo-Json -Depth 6
[System.IO.File]::WriteAllText($manifestPath, $json, (New-Object System.Text.UTF8Encoding $false))
Write-Host "Manifesto publicado: $manifestPath (versão $Version)"
Write-Host ("BASEPACK {0} bytes {1}" -f $baseSize, $baseHash)

$privKeyPath = 'D:\dev\secrets\muforja-patch-signing.key'
$signerDll   = 'D:\dev\scripts\PatchSigner\bin\Release\net10.0\PatchSigner.dll'
if ((Test-Path -LiteralPath $privKeyPath) -and (Test-Path -LiteralPath $signerDll)) {
  $sigOut = "$manifestPath.sig"
  & dotnet $signerDll sign $privKeyPath $manifestPath $sigOut | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Falha ao assinar manifest.json" }
  Write-Host "Assinatura digital gerada: $sigOut"
} else {
  Write-Warning "Chave de assinatura não encontrada em $privKeyPath — manifest.json não assinado."
}
