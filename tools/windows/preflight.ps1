# Read-only Windows inventory; no network, credentials, installation or configuration changes.
$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT') { throw 'Windows required' }
$tools = @(
  @{ Name='git'; Command='git.exe'; Arguments=@('--version') },
  @{ Name='node'; Command='node.exe'; Arguments=@('--version') },
  @{ Name='npm'; Command='npm.cmd'; Arguments=@('--version') },
  @{ Name='docker'; Command='docker.exe'; Arguments=@('--version') },
  @{ Name='psql'; Command='psql.exe'; Arguments=@('--version') },
  @{ Name='supabase'; Command='supabase.exe'; Arguments=@('--version') }
)
$versions = foreach ($t in $tools) {
  $c = Get-Command $t.Command -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $c) { [pscustomobject]@{ Tool=$t.Name; Status='NOT_IN_PATH'; Version=$null }; continue }
  try {
    $argList = $t.Arguments
    $v = (& $c.Source @argList 2>$null | Select-Object -First 1)
    if ($LASTEXITCODE -ne 0 -or [string]$v -notmatch '^[A-Za-z0-9 ._(),+\-]{1,120}$') { throw 'Unconfirmed' }
    [pscustomobject]@{ Tool=$t.Name; Status='FOUND'; Version=[string]$v }
  } catch { [pscustomobject]@{ Tool=$t.Name; Status='UNCONFIRMED'; Version=$null } }
}
$ports = foreach ($p in @(5432,54321,54322,54323,54324)) {
  try {
    $listeners = @(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object LocalPort -eq $p)
    $status = if ($listeners.Count -eq 0) {'NO_LISTENER_OBSERVED'} elseif (@($listeners | Where-Object { $_.LocalAddress -notin @('127.0.0.1','::1') }).Count -gt 0) {'NON_LOOPBACK_LISTENER'} else {'LOOPBACK_LISTENER'}
    [pscustomobject]@{Port=$p; Status=$status}
  } catch { [pscustomobject]@{Port=$p; Status='UNCONFIRMED'} }
}
[pscustomobject]@{
  PowerShell=$PSVersionTable.PSVersion.ToString()
  Architecture=[System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString()
  Tools=@($versions)
  Ports=@($ports)
  Note='Inventory only. No proof of service identity or security. Supabase may be project-local; psql may be installed outside PATH.'
} | ConvertTo-Json -Depth 4
