# Inspect PostgreSQL timezone and timestamp conversion
$ErrorActionPreference = "Stop"

$workspaceDir = (Get-Item $PSScriptRoot).Parent.FullName
$pgDir = Join-Path $workspaceDir "pg_server"
$pgData = Join-Path $workspaceDir "pg_data"
$pgBin = Join-Path $pgDir "pgsql\bin"
$pgCtl = Join-Path $pgBin "pg_ctl.exe"

Write-Host ">>> Starting PostgreSQL on port 5433..."
& $pgCtl -D $pgData -o "-p 5433" start
Start-Sleep -Seconds 3

try {
    $env:AEGIS_STORAGE_ENGINE = "postgres"
    $env:AEGIS_PG_HOST = "localhost"
    $env:AEGIS_PG_PORT = "5433"
    $env:AEGIS_PG_DATABASE = "aegis_erp"
    $env:AEGIS_PG_USER = "postgres"
    $env:AEGIS_PG_PASSWORD = ""
    
    $global:AegisTestContext = $true
    . (Join-Path $workspaceDir "server.ps1")
    
    $conn = $global:Repo.GetConnection()
    $conn.Open()
    try {
        $cmd = New-Object Npgsql.NpgsqlCommand("SHOW TIME ZONE; SELECT timestamp, timestamp AT TIME ZONE 'UTC' as utc_ts FROM audit_logs WHERE id = 'f81febb9-424c-484a-87cc-281626af81b3'", $conn)
        $reader = $cmd.ExecuteReader()
        if ($reader.Read()) {
            Write-Host "  DB Time Zone: $($reader.GetValue(0))"
        }
        if ($reader.NextResult() -and $reader.Read()) {
            Write-Host "  Timestamp:    $($reader['timestamp'])"
            Write-Host "  UTC TS:       $($reader['utc_ts'])"
        }
        $reader.Close()
    }
    finally {
        $conn.Close()
    }
}
catch {
    Write-Host "[ERROR] $_" -ForegroundColor Red
}
finally {
    Write-Host ">>> Stopping PostgreSQL..."
    & $pgCtl -D $pgData stop
}
