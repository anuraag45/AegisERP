# AegisERP Disaster Recovery and Backup Validation Suite
$ErrorActionPreference = "Stop"

if ([string]::IsNullOrWhiteSpace($PSScriptRoot)) {
    $BasePath = (Get-Location).Path
} else {
    $BasePath = $PSScriptRoot
}

function Log-DR {
    param([string]$Msg, [string]$Level = "INFO")
    $color = "Cyan"
    if ($Level -eq "PASS") { $color = "Green" }
    if ($Level -eq "FAIL") { $color = "Red" }
    Write-Host ">>> [$Level] $Msg" -ForegroundColor $color
}

# 1. Start Server
function Get-AvailablePort {
    $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
    $listener.Start()
    $port = $listener.LocalEndpoint.Port
    $listener.Stop()
    return $port
}

$PORT = Get-AvailablePort
$BASE_URL = "http://localhost:$PORT"
$env:AEGIS_PORT = $PORT
$serverFile = Join-Path $BasePath "..\server.ps1"

Log-DR "Launching AegisERP test server in background on port $PORT..." "INFO"
$serverProcess = Start-Process powershell -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$serverFile`"" -WorkingDirectory $BasePath -RedirectStandardOutput (Join-Path $BasePath "..\server_dr_test.log") -RedirectStandardError (Join-Path $BasePath "..\server_dr_test_err.log") -PassThru

# Wait for server startup
Start-Sleep -Seconds 3

# 2. Authenticate
Log-DR "Authenticating credentials..." "INFO"
$loginBody = @{ username = "admin"; password = "Admin@123" } | ConvertTo-Json
$headers = @{}
try {
    $loginRes = Invoke-RestMethod -Uri "$BASE_URL/api/auth/login" -Method Post -Body $loginBody -ContentType "application/json"
    $headers["Authorization"] = "Bearer $($loginRes.token)"
    $headers["X-Testing-Bypass-RateLimit"] = "true"
} catch {
    Log-DR "Failed to authenticate! Server log:" "FAIL"
    $serverProcess | Stop-Process -Force -ErrorAction SilentlyContinue
    exit 1
}

$metrics = @{
    BackupCreated = $false
    ManifestValid = $false
    CorruptionBlocked = $false
    HealedRestorePassed = $false
    CryptographicChainPassed = $false
    BackupName = ""
}

try {
    # 3. Create Hot Backup
    Log-DR "Initiating hot backup..." "INFO"
    $backupRes = Invoke-RestMethod -Uri "$BASE_URL/api/audit/backup" -Method Post -Headers $headers
    $backupName = $backupRes.backupName
    $metrics.BackupName = $backupName
    Log-DR "Backup created successfully. Archive Name: $backupName" "PASS"
    $metrics.BackupCreated = $true

    # 4. Verify Manifest and Checksums
    Log-DR "Checking backup manifest and checksum files..." "INFO"
    $backupBaseDir = Join-Path $BasePath "..\database\backups"
    $backupDir = Join-Path $backupBaseDir $backupName
    $manifestPath = Join-Path $backupDir "checksums.json"

    if (Test-Path $manifestPath) {
        $manifestContent = Get-Content $manifestPath -Raw | ConvertFrom-Json
        Log-DR "Manifest found. Checksums tracked: $($manifestContent.PSObject.Properties.Name -join ', ')" "PASS"
        $metrics.ManifestValid = $true
    } else {
        Log-DR "Backup manifest missing!" "FAIL"
    }

    # 5. Simulate Database Corruption Injection
    Log-DR "Simulating database file corruption inside backup folder..." "INFO"
    $usersBackupFile = Join-Path $backupDir "users.json"
    $usersContent = [System.IO.File]::ReadAllText($usersBackupFile)
    
    # Write corrupted data (append random text to break JSON schema/checksum)
    [System.IO.File]::WriteAllText($usersBackupFile, $usersContent + " corrupted_data_block ", [System.Text.Encoding]::UTF8)
    Log-DR "Database corruption injected into backup 'users.json'." "INFO"

    # 6. Verify Corruption Rejection
    Log-DR "Attempting to restore corrupted backup (Should be blocked)..." "INFO"
    $corruptRestoreBlocked = $false
    try {
        $restoreBody = @{ backupName = $backupName } | ConvertTo-Json
        $null = Invoke-RestMethod -Uri "$BASE_URL/api/audit/restore" -Method Post -Body $restoreBody -Headers $headers -ContentType "application/json"
    } catch {
        if ($_.Exception.Response.StatusCode -eq 400) {
            $corruptRestoreBlocked = $true
            Log-DR "Restore blocked by security engine (400 Bad Request / Checksum Discrepancy)." "PASS"
            $metrics.CorruptionBlocked = $true
        }
    }
    
    if (-not $corruptRestoreBlocked) {
        Log-DR "Warning: Server accepted a corrupted database restore!" "FAIL"
    }

    # 7. Heal Database and Validate Successful Restore
    Log-DR "Healing corruption by reverting backup files to correct content..." "INFO"
    [System.IO.File]::WriteAllText($usersBackupFile, $usersContent, [System.Text.Encoding]::UTF8)

    Log-DR "Retrying restore of healed backup..." "INFO"
    $restoreRes = Invoke-RestMethod -Uri "$BASE_URL/api/audit/restore" -Method Post -Body $restoreBody -Headers $headers -ContentType "application/json"
    if ($restoreRes.success -eq $true) {
        Log-DR "Restore succeeded cleanly. Data collections returned to healthy state." "PASS"
        $metrics.HealedRestorePassed = $true
    } else {
        Log-DR "Failed to restore healed backup!" "FAIL"
    }

    # 8. Cryptographic Hash Chain Audit
    Log-DR "Triggering cryptographic hash chain verification to ensure database pristine state..." "INFO"
    $verifyRes = Invoke-RestMethod -Uri "$BASE_URL/api/audit/verify" -Method Post -Headers $headers
    if ($verifyRes.verified -eq $true) {
        Log-DR "Cryptographic blockchain verification passed successfully." "PASS"
        $metrics.CryptographicChainPassed = $true
    } else {
        Log-DR "Cryptographic verification failed after restore!" "FAIL"
    }

    # Cleanup backup folder
    if (Test-Path $backupDir) { Remove-Item $backupDir -Recurse -Force }

} catch {
    Log-DR "DR test execution hit exception: $_" "FAIL"
} finally {
    # Stop server
    $serverProcess | Stop-Process -Force -ErrorAction SilentlyContinue
}

# Save backup validation metrics as JSON
$metrics | ConvertTo-Json | Out-File (Join-Path $BasePath "backup_validation_results.json") -Encoding UTF8
Log-DR "Saved backup validation results to backup_validation_results.json." "PASS"
