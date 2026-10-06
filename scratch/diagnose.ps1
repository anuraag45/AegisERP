$global:AegisTestContext = $true
. .\server.ps1
Initialize-Database

$logs = @(Get-Collection "audit_logs")
Write-Host "Total logs: $($logs.Count)"
for ($i = 190; $i -lt $logs.Count; $i++) {
    $l = $logs[$i]
    Write-Host "Index ${i} - id='$($l.id)', action='$($l.action)', hash='$($l.hash)', previousHash='$($l.previousHash)'"
}
