# AegisERP Cryptographic Chain Debugger
# Connects to active PostgreSQL instance and audits audit logs block signatures.

# Determine ERP root path dynamically (script directory or current location)
if ([string]::IsNullOrWhiteSpace($PSScriptRoot)) {
    $BasePath = (Get-Location).Path
} else {
    $BasePath = $PSScriptRoot
}

# Ensure environment variables for PostgreSQL connection (fallback defaults)
if (-not $env:AEGIS_PG_HOST) { $env:AEGIS_PG_HOST = "localhost" }
if (-not $env:AEGIS_PG_PORT) { $env:AEGIS_PG_PORT = "5433" }
if (-not $env:AEGIS_PG_DATABASE) { $env:AEGIS_PG_DATABASE = "aegis_erp" }
if (-not $env:AEGIS_PG_USER) { $env:AEGIS_PG_USER = "postgres" }
if (-not $env:AEGIS_PG_PASSWORD) { $env:AEGIS_PG_PASSWORD = "" }

# Function to load Npgsql driver
function Load-NpgsqlDriver {
    # Resolve library path relative to workspace root directory (parent of scratch)
    $parentDir = Split-Path $BasePath -Parent
    $libDir = Join-Path $parentDir "npgsql_lib"
    $dllPath = Join-Path $libDir "Npgsql.dll"
    
    if (-not (Test-Path $dllPath)) {
        Write-Host ">>> Error: Npgsql.dll not found at $dllPath" -ForegroundColor Red
        throw "Npgsql driver missing"
    }
    [System.Reflection.Assembly]::LoadFrom($dllPath) | Out-Null
}

# Load the driver
Load-NpgsqlDriver

# Build connection string (use same env vars as server)
$pgHost = if ($null -ne $env:AEGIS_PG_HOST) { $env:AEGIS_PG_HOST } else { "localhost" }
$port   = if ($null -ne $env:AEGIS_PG_PORT) { $env:AEGIS_PG_PORT } else { "5432" }
$db     = if ($null -ne $env:AEGIS_PG_DATABASE) { $env:AEGIS_PG_DATABASE } else { "aegis_erp" }
$user   = if ($null -ne $env:AEGIS_PG_USER) { $env:AEGIS_PG_USER } else { "postgres" }
$pass   = if ($null -ne $env:AEGIS_PG_PASSWORD) { $env:AEGIS_PG_PASSWORD } else { "" }
$connStr = "Server=$pgHost;Port=$port;Database=$db;User Id=$user;Password=$pass;Pooling=true;MinPoolSize=1;MaxPoolSize=20;"

# Query audit logs
$connection = New-Object Npgsql.NpgsqlConnection($connStr)
$connection.Open()
$cmd = $connection.CreateCommand()
$cmd.CommandText = "SELECT id, timestamp, user_id AS userId, username, tenant_id AS tenantId, action, entity_type AS entityType, entity_id AS entityId, details, ip_address AS ipAddress, hash, previous_hash AS previousHash FROM audit_logs ORDER BY serial_id"
$reader = $cmd.ExecuteReader()
$logs = @()
while ($reader.Read()) {
    $log = [pscustomobject]@{
        id            = $reader["id"]
        timestamp     = ([DateTime]$reader["timestamp"]).ToString("yyyy-MM-ddTHH:mm:ssZ")
        userId        = $reader["userId"]
        username      = $reader["username"]
        tenantId      = $reader["tenantId"]
        action        = $reader["action"]
        entityType    = $reader["entityType"]
        entityId      = $reader["entityId"]
        details       = $reader["details"]
        ipAddress     = $reader["ipAddress"]
        hash          = $reader["hash"]
        previousHash  = $reader["previousHash"]
    }
    $logs += $log
}
$reader.Close()
$connection.Close()

Write-Host ">>> Total logs fetched for cryptographic audit: $($logs.Count)" -ForegroundColor Cyan

# Sort naturally
$sortedLogs = $logs # Array is already ordered by SQL query (ORDER BY timestamp, id)
$expectedPrevHash = "0000000000000000000000000000000000000000000000000000000000000000"

for ($i = 0; $i -lt $sortedLogs.Count; $i++) {
    $log = $sortedLogs[$i]
    if ([string]::IsNullOrEmpty($log.hash) -and [string]::IsNullOrEmpty($log.previousHash)) { continue }
    $payloadStr = "$($log.id)|$($log.timestamp)|$($log.userId)|$($log.username)|$($log.tenantId)|$($log.action)|$($log.entityType)|$($log.entityId)|$($log.details)|$($log.ipAddress)|$($log.previousHash)"
    $sha = [System.Security.Cryptography.SHA256]::Create()
    $payloadBytes = [System.Text.Encoding]::UTF8.GetBytes($payloadStr)
    $hashBytes = $sha.ComputeHash($payloadBytes)
    $sha.Dispose()
    $computedHash = [System.BitConverter]::ToString($hashBytes).Replace("-", "").ToLower()

    Write-Host ">>> Audit Block $i | ID: $($log.id) | Action: $($log.action)" -ForegroundColor Cyan
    Write-Host "  Stored Hash:   $($log.hash)"
    Write-Host "  Computed Hash: $computedHash"
    Write-Host "  Stored Prev:   $($log.previousHash)"
    Write-Host "  Expected Prev: $expectedPrevHash"

    if ($computedHash -ne $log.hash) {
        Write-Host "  [MISMATCH] Stored and computed hash mismatch!" -ForegroundColor Red
        Write-Host "  Payload string: '$payloadStr'" -ForegroundColor Yellow
    } else {
        Write-Host "  [OK] Hash matches computed signature." -ForegroundColor Green
    }
    if ($log.previousHash -ne $expectedPrevHash) {
        Write-Host "  [MISMATCH] Stored and expected previousHash mismatch!" -ForegroundColor Red
    } else {
        Write-Host "  [OK] Previous hash chain link aligns." -ForegroundColor Green
    }
    $expectedPrevHash = $log.hash
}
