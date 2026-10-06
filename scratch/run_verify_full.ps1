$global:AegisTestContext = $true
. (Join-Path (Get-Item $PSScriptRoot).Parent.FullName "server.ps1")

# Helper to create dummy audit entries
function New-DummyAudit {
    param([int]$seq)
    Write-AuditLog -UserId "user$seq" -Username "User $seq" -TenantId "tenant1" -Action "TEST_ACTION_$seq" -EntityType "test" -EntityId "id$seq" -Details "Details for $seq" -IPAddress "127.0.0.1"
}

# Clear existing audit collection for clean test
$null = Save-Collection "audit" @()

# Generate 3 audit records
1..3 | ForEach-Object { New-DummyAudit $_ }

# Verify chain after creation
$verifyBefore = Verify-AuditLogChain

# Tamper the second record (index 1)
$audit = Get-Collection "audit"
if ($audit.Count -gt 1) {
    $audit[1].Action = "TAMPERED_ACTION"
    # Save modified collection back
    $null = Save-Collection "audit" $audit
}

# Verify chain after tampering
$verifyAfter = Verify-AuditLogChain

# Output results
[PSCustomObject]@{
    totalLogsBefore = $verifyBefore.totalLogsVerified
    tamperedCountBefore = $verifyBefore.tamperedCount
    totalLogsAfter = $verifyAfter.totalLogsVerified
    tamperedCountAfter = $verifyAfter.tamperedCount
    detailsBefore = $verifyBefore.details
    detailsAfter = $verifyAfter.details
} | ConvertTo-Json -Depth 5
