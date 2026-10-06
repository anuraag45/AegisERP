$global:AegisTestContext = $true
. .\server.ps1
Initialize-Database

$report = Verify-AuditLogChain
Write-Host "Verification result: $($report.verified)"
Write-Host "Total verified: $($report.totalLogsVerified)"
Write-Host "Tampered count: $($report.tamperedCount)"
if ($report.tamperedCount -gt 0) {
    Write-Host "Tampered details:"
    $report.details | Where-Object { $_.status -eq "TAMPERED" } | Format-List *
}
