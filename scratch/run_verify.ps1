$global:AegisTestContext = $true
. (Join-Path (Get-Item $PSScriptRoot).Parent.FullName "server.ps1")
Verify-AuditLogChain | ConvertTo-Json -Depth 5
