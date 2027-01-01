# MU FORJA - firewall do Windows (rodar como Administrador). NÃO executado no KarczevskiPC por decisão do Rafael.
$ErrorActionPreference = 'Stop'
$gamePorts = @('3000','3001','5173','44405','44406','45901','45902','45903','45904','45905','45906','45980')

foreach ($ruleName in @('OpenMU LAN Stack', 'OpenMU ZeroTier')) {
  $r = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue
  if ($r) {
    $r | Get-NetFirewallPortFilter | Set-NetFirewallPortFilter -LocalPort $gamePorts
    Write-Host "Atualizado $ruleName (porta 80 removida)"
  }
}

foreach ($spec in @(
  @{ Name = 'MU FORJA Block Admin 80 Remote'; Port = '80' },
  @{ Name = 'MU FORJA Block Postgres 5432 Remote'; Port = '5432' }
)) {
  Get-NetFirewallRule -DisplayName $spec.Name -ErrorAction SilentlyContinue | Remove-NetFirewallRule
  New-NetFirewallRule -DisplayName $spec.Name -Direction Inbound -Action Block -Protocol TCP -LocalPort $spec.Port -Profile Any -RemoteAddress Any | Out-Null
  Write-Host "Criada regra de bloqueio: $($spec.Name)"
}
