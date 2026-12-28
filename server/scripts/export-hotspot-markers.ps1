# Exports tight hotspot markers from OpenMU PostgreSQL into Data/Local/HotspotMarkers.txt
# Format: MapId|X|Y|MobCount|Label
param(
  [string]$OutPath = 'D:\dev\MuClient\Data\Local\HotspotMarkers.txt'
)

$ErrorActionPreference = 'Stop'

$mapIds = '0,1,2,3,4,6,7,8,10,33,37,38,51,56,57,63,80,81'

$sql = @"
SELECT
  md."Number" AS map_id,
  msa."X1", msa."Y1", msa."X2", msa."Y2",
  msa."Quantity",
  mdef."Number" AS mob_id,
  split_part(mdef."Designation", '||', 1) AS mob_name
FROM config."MonsterSpawnArea" msa
JOIN config."GameMapDefinition" md ON md."Id" = msa."GameMapId"
JOIN config."MonsterDefinition" mdef ON mdef."Id" = msa."MonsterDefinitionId"
WHERE md."Number" IN ($mapIds)
  AND mdef."ObjectKind" = 0
  AND msa."SpawnTrigger" = 0
  AND (msa."X2" - msa."X1") <= 5
  AND (msa."Y2" - msa."Y1") <= 5
  AND msa."Quantity" >= 2
ORDER BY md."Number", msa."X1", msa."Y1";
"@

$raw = $sql | docker exec -i openmu-db psql -U postgres -d openmu -t -A -F '|'
if ($LASTEXITCODE -ne 0) { throw "psql failed with exit code $LASTEXITCODE" }

# Known boss/special mob IDs to exclude just in case
$bossIds = @(42,43,44,53,54,55,56,78,79,80,81,82,83,275,295,309,340,349,361,362,363,365,459,460,461,462,560,561)

# Arena cage mapping (matches ArenaWarpCommandPlugIn.cs)
$arenaCages = @(
  @{ Num = 1;  X = 10; Y = 38 },
  @{ Num = 2;  X = 29; Y = 38 },
  @{ Num = 3;  X = 46; Y = 38 },
  @{ Num = 4;  X = 10; Y = 56 },
  @{ Num = 5;  X = 29; Y = 56 },
  @{ Num = 6;  X = 46; Y = 56 },
  @{ Num = 7;  X = 10; Y = 74 },
  @{ Num = 8;  X = 29; Y = 74 },
  @{ Num = 9;  X = 46; Y = 78 },
  @{ Num = 10; X = 47; Y = 88 },
  @{ Num = 11; X = 10; Y = 92 },
  @{ Num = 12; X = 29; Y = 92 }
)

$byMap = @{}
foreach ($line in $raw) {
  if ([string]::IsNullOrWhiteSpace($line)) { continue }
  $parts = $line.Split('|')
  if ($parts.Length -lt 8) { continue }
  $mapId = [int]$parts[0]
  $x1 = [int]$parts[1]; $y1 = [int]$parts[2]
  $x2 = [int]$parts[3]; $y2 = [int]$parts[4]
  $qty = [int]$parts[5]
  $mobId = [int]$parts[6]
  $mobName = $parts[7].Trim()
  if ($bossIds -contains $mobId) { continue }

  $cx = [int][Math]::Round(($x1 + $x2) / 2.0)
  $cy = [int][Math]::Round(($y1 + $y2) / 2.0)

  if (-not $byMap.ContainsKey($mapId)) { $byMap[$mapId] = New-Object System.Collections.ArrayList }
  [void]$byMap[$mapId].Add([PSCustomObject]@{
    MapId = $mapId; X = $cx; Y = $cy; Qty = $qty; MobName = $mobName
  })
}

$lines = New-Object System.Collections.Generic.List[string]
$lines.Add('# MapId|X|Y|MobCount|Label')

$countsByMap = [ordered]@{}
foreach ($mapId in ($byMap.Keys | Sort-Object)) {
  $rows = $byMap[$mapId]
  $clusters = New-Object System.Collections.ArrayList
  foreach ($r in $rows) {
    $merged = $false
    foreach ($c in $clusters) {
      $dx = [Math]::Abs($c.X - $r.X)
      $dy = [Math]::Abs($c.Y - $r.Y)
      if ($dx -le 4 -and $dy -le 4) {
        $totalW = $c.Qty + $r.Qty
        $c.X = [int][Math]::Round(($c.X * $c.Qty + $r.X * $r.Qty) / [double]$totalW)
        $c.Y = [int][Math]::Round(($c.Y * $c.Qty + $r.Y * $r.Qty) / [double]$totalW)
        $c.Qty = $totalW
        if (-not $c.Mobs.ContainsKey($r.MobName)) { $c.Mobs[$r.MobName] = 0 }
        $c.Mobs[$r.MobName] += $r.Qty
        $merged = $true
        break
      }
    }
    if (-not $merged) {
      $mobs = @{}
      $mobs[$r.MobName] = $r.Qty
      [void]$clusters.Add([PSCustomObject]@{
        X = $r.X; Y = $r.Y; Qty = $r.Qty; Mobs = $mobs
      })
    }
  }

  $mapCount = 0
  foreach ($c in ($clusters | Sort-Object X, Y)) {
    if ($c.Qty -lt 10) { continue }
    $topMobs = ($c.Mobs.GetEnumerator() | Sort-Object Value -Descending | Select-Object -First 2 | ForEach-Object { $_.Key }) -join ' / '
    $label = $topMobs
    if ($mapId -eq 6) {
      foreach ($cage in $arenaCages) {
        if ([Math]::Abs($c.X - $cage.X) -le 4 -and [Math]::Abs($c.Y - $cage.Y) -le 4) {
          $label = "Gaiola $($cage.Num) - $topMobs"
          $c.X = $cage.X
          $c.Y = $cage.Y
          break
        }
      }
    }
    $lines.Add("$mapId|$($c.X)|$($c.Y)|$($c.Qty)|$label")
    $mapCount++
  }
  $countsByMap["$mapId"] = $mapCount
}

$outDir = Split-Path -Parent $OutPath
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
[System.IO.File]::WriteAllLines($OutPath, $lines, (New-Object System.Text.UTF8Encoding $false))

$total = $lines.Count - 1
Write-Host "Exported $total hotspot markers to $OutPath"
foreach ($k in $countsByMap.Keys) {
  Write-Host ("  Map {0,2}: {1} markers" -f $k, $countsByMap[$k])
}
