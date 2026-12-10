param([Parameter(Mandatory=$true)][ValidatePattern('^[a-f0-9]{40}$')][string]$ExpectedRevision)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$root = 'D:\LCM-Sandbox\cli-homologation'
$private = 'D:\LCM-Sandbox\private'
$destDir = Join-Path $private 'bootstrap\cli-preview'
$sdk = Join-Path $private 'bootstrap\auth-sdk'
if ($PSVersionTable.PSVersion.Major -lt 7 -or -not $IsWindows) { throw 'PowerShell 7 Windows required' }
if ($env:NODE_OPTIONS -or $env:NODE_PATH -or $env:CI -or $env:GITHUB_ACTIONS) { throw 'Unexpected Node/CI environment' }
if ((git -C $root rev-parse HEAD) -ne $ExpectedRevision -or (git -C $root status --porcelain)) { throw 'Checkout not confirmed' }
if ((git -C $root remote get-url origin) -ne 'https://github.com/guigrigoli-design/lcm-content-sandbox.git') { throw 'Sandbox remote required' }
$me = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
function Assert-Private([string]$p) {
    $item = Get-Item -LiteralPath $p -Force
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Reparse point denied' }
    $acl = Get-Acl -LiteralPath $p
    if ($p -eq $private -and -not $acl.AreAccessRulesProtected) { throw 'Private root inheritance not protected' }
    foreach ($rule in $acl.Access) {
        $sid = $rule.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value
        if ($sid -notin @($me,'S-1-5-18') -or $rule.AccessControlType -ne 'Allow') { throw 'Unexpected private ACL' }
    }
    $owner = $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value
    if ($owner -notin @($me,'S-1-5-18','S-1-5-32-544')) { throw 'Unexpected owner' }
}
foreach ($p in @($private,(Join-Path $private 'bootstrap'),$sdk)) { Assert-Private $p }
$manifest = Get-Content -LiteralPath (Join-Path $sdk 'package.json') -Raw | ConvertFrom-Json -AsHashtable
$lock = Get-Content -LiteralPath (Join-Path $sdk 'package-lock.json') -Raw | ConvertFrom-Json -AsHashtable
if ($manifest['dependencies']['@supabase/supabase-js'] -ne '2.120.0' -or $lock['packages']['node_modules/@supabase/supabase-js']['version'] -ne '2.120.0') { throw 'Pinned SDK required' }
foreach ($p in @((Join-Path $sdk 'package.json'),(Join-Path $sdk 'package-lock.json'),(Join-Path $sdk 'node_modules'))) { Assert-Private $p }
Get-ChildItem -LiteralPath (Join-Path $sdk 'node_modules') -Recurse -Force | ForEach-Object { Assert-Private $_.FullName }
if (-not (Test-Path -LiteralPath $destDir)) { New-Item -ItemType Directory -Path $destDir | Out-Null }
Assert-Private $destDir
$source = Join-Path $root 'tools\content-review\windows-private-bootstrap.cjs'
$dest = Join-Path $destDir 'windows-private-bootstrap.cjs'
if (Test-Path -LiteralPath $dest) {
    Assert-Private $dest
    if ((Get-FileHash $source).Hash -ne (Get-FileHash $dest).Hash) { throw 'Existing private bootstrap differs; do not overwrite' }
} else { Copy-Item -LiteralPath $source -Destination $dest -ErrorAction Stop }
Assert-Private $dest
if ((Get-FileHash $source).Hash -ne (Get-FileHash $dest).Hash) { throw 'Bootstrap copy mismatch' }
Write-Host 'PASS: PRIVATE_BOOTSTRAP_AND_SDK'
$docker = (Get-Command docker.exe -CommandType Application).Source
$node = (Get-Command node.exe -CommandType Application).Source
$pwsh = (Get-Process -Id $PID).Path
if ((& $docker --context desktop-linux info --format '{{.OSType}}') -ne 'linux') { throw 'Docker Linux context required' }
$ports = @(Get-NetTCPConnection -State Listen | Where-Object { $_.LocalPort -eq 5432 -or $_.LocalPort -in (54320..54330) })
if ($ports | Where-Object { $_.LocalAddress -notin @('127.0.0.1','::1') }) { throw 'Non-loopback port detected; stop local Supabase' }
foreach ($port in @(5432,54321,54322,54323,54324)) { if (-not ($ports | Where-Object { $_.LocalPort -eq $port -and $_.LocalAddress -eq '127.0.0.1' })) { throw "Required loopback port missing: $port" } }
$db = & $docker --context desktop-linux inspect --format '{{.State.Health.Status}}' supabase_db_lcm-auth-local
if ($db -ne 'healthy') { throw 'Local database not healthy' }
Write-Host 'PASS: LOOPBACK_AND_LOCAL_DATABASE'
& $node (Join-Path $root 'tools\content-review\windows-cli-homologation.cjs') $pwsh $docker --synthetic-cli-only
