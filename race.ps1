param([string]$RaceWorker)
$ErrorActionPreference='Stop'
$global:AegisTestContext=$true
. "$PSScriptRoot/server.ps1"
$user=Get-Collection users
$session=@{username='admin';userId=$user.id;tenantId='tenant-default'}
$proposal=Invoke-Operations $session ([pscustomobject]@{action='preview';tool='sale';sku='ABC';units=4;party='c1'}) localhost
Set-Content "$env:AEGIS_DATA/$RaceWorker.ready" 'ok'
$until=[datetime]::UtcNow.AddSeconds(120)
while (!(Test-Path "$env:AEGIS_DATA/start")) {
    if ([datetime]::UtcNow -gt $until) {throw 'Barrier timeout'}
    Start-Sleep -Milliseconds 20
}
try {
    $null=Invoke-Operations $session ([pscustomobject]@{action='confirm';id=$proposal.proposal.id}) localhost
    $outcome='committed'
} catch {
    if ($_.Exception.Message -notin 'invalid_stock','stale') {throw}
    $outcome='denied'
}
Set-Content "$env:AEGIS_DATA/$RaceWorker.result" $outcome
