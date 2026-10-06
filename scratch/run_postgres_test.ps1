# AegisERP Automated Live PostgreSQL Validation Harness
# Downloads portable PostgreSQL binaries, runs database instance, executes test.ps1 against it, and shuts down.

$ErrorActionPreference = "Stop"

if ([string]::IsNullOrWhiteSpace($PSScriptRoot)) {
    $BasePath = (Get-Location).Path
} else {
    $BasePath = $PSScriptRoot
}

# Resolve parent workspace directory dynamically
$workspaceDir = (Get-Item $BasePath).Parent.FullName

Write-Host ">>> Starting Live PostgreSQL Validation Harness" -ForegroundColor Cyan
Write-Host ">>> Workspace Directory: $workspaceDir" -ForegroundColor Cyan

$pgZip = Join-Path $workspaceDir "postgresql_binaries.zip"
$pgDir = Join-Path $workspaceDir "pg_server"
$pgData = Join-Path $workspaceDir "pg_data"
$pgPort = 5433

# 1. Download PostgreSQL Windows binaries if not already downloaded
if (-not (Test-Path $pgZip) -and -not (Test-Path $pgDir)) {
    Write-Host ">>> Downloading PostgreSQL 16.2 binaries (349 MB)..." -ForegroundColor Cyan
    $url = "https://get.enterprisedb.com/postgresql/postgresql-16.2-1-windows-x64-binaries.zip"
    $wc = New-Object System.Net.WebClient
    $wc.DownloadFile($url, $pgZip)
    Write-Host ">>> Download complete." -ForegroundColor Green
}

# 2. Extract binaries
if (-not (Test-Path $pgDir)) {
    Write-Host ">>> Extracting PostgreSQL binaries..." -ForegroundColor Cyan
    Expand-Archive -Path $pgZip -DestinationPath $pgDir -Force
    Write-Host ">>> Extraction complete." -ForegroundColor Green
    if (Test-Path $pgZip) { Remove-Item $pgZip -Force }
}

$pgBin = Join-Path $pgDir "pgsql\bin"

# 3. Clean and Initialize Database cluster
if (Test-Path $pgData) {
    Write-Host ">>> Cleaning old data folder..." -ForegroundColor Cyan
    Remove-Item $pgData -Recurse -Force | Out-Null
}
New-Item -ItemType Directory -Path $pgData | Out-Null

Write-Host ">>> Initializing database cluster with initdb..." -ForegroundColor Cyan
$initdb = Join-Path $pgBin "initdb.exe"
& $initdb -D $pgData -U postgres --auth-local=trust --auth-host=trust
if ($LASTEXITCODE -ne 0) {
    throw "initdb failed with exit code $LASTEXITCODE"
}
Write-Host ">>> Database cluster successfully initialized." -ForegroundColor Green

# 4. Start PostgreSQL Server in user-mode on port 5433
Write-Host ">>> Starting PostgreSQL server on port $pgPort..." -ForegroundColor Cyan
$pgCtl = Join-Path $pgBin "pg_ctl.exe"
# -F disables fsync for ultra-fast disk-write performance during verification tests
& $pgCtl -D $pgData -o "-F -p $pgPort" start
if ($LASTEXITCODE -ne 0) {
    throw "pg_ctl start failed with exit code $LASTEXITCODE"
}

# Wait for database server to initialize completely
Start-Sleep -Seconds 5

# 5. Create aegis_erp database
Write-Host ">>> Creating aegis_erp database..." -ForegroundColor Cyan
$createdb = Join-Path $pgBin "createdb.exe"
& $createdb -p $pgPort -U postgres aegis_erp
if ($LASTEXITCODE -ne 0) {
    throw "createdb failed with exit code $LASTEXITCODE"
}
Write-Host ">>> Database aegis_erp successfully created." -ForegroundColor Green

# 6. Configure environment variables and invoke regression test suite
Write-Host ">>> Invoking test suite (test.ps1) against live PostgreSQL instance..." -ForegroundColor Cyan
$env:AEGIS_STORAGE_ENGINE = "postgres"
$env:AEGIS_PG_HOST = "localhost"
$env:AEGIS_PG_PORT = "$pgPort"
$env:AEGIS_PG_DATABASE = "aegis_erp"
$env:AEGIS_PG_USER = "postgres"
$env:AEGIS_PG_PASSWORD = "" # Trust authentication ignores password

$testScript = Join-Path $workspaceDir "test.ps1"
$testOutputLog = Join-Path $workspaceDir "postgres_test_output.log"

# Run tests capturing output using native redirect
& powershell -NoProfile -ExecutionPolicy Bypass -File $testScript > $testOutputLog
$testsPassed = ($LASTEXITCODE -eq 0)
$logContent = Get-Content $testOutputLog -Raw

Write-Host "==========================================" -ForegroundColor Gray
Write-Host "            TEST EXECUTION LOG            " -ForegroundColor Gray
Write-Host "==========================================" -ForegroundColor Gray
Write-Host $logContent
Write-Host "==========================================" -ForegroundColor Gray

# Run audit log hash chain verification
Write-Host ">>> Running audit log hash chain verification..." -ForegroundColor Cyan
# 6.5 DIAGNOSTIC: Query users table
Write-Host ">>> DIAGNOSTIC: Querying users table from aegis_erp database..." -ForegroundColor Yellow
$psql = Join-Path $pgBin "psql.exe"
& $psql -p $pgPort -U postgres -d aegis_erp -c "SELECT id, username, mfa_enabled, length(mfa_secret_encrypted) as mfa_secret_len, mfa_recovery_codes_encrypted FROM users"

$debugScript = Join-Path $BasePath "debug_chain.ps1"
& powershell -ExecutionPolicy Bypass -File $debugScript

# 7. Shut down PostgreSQL Server cleanly
Write-Host ">>> Stopping PostgreSQL server..." -ForegroundColor Cyan
& $pgCtl -D $pgData stop

# 8. Clean up data files
Write-Host ">>> Cleaning up cluster files..." -ForegroundColor Cyan
Remove-Item $testOutputLog -Force -ErrorAction SilentlyContinue | Out-Null

# 9. Report overall result
if ($testsPassed) {
    Write-Host ">>> LIVE POSTGRESQL VALIDATION SUCCESSFUL!" -ForegroundColor Green
    exit 0
} else {
    Write-Host ">>> LIVE POSTGRESQL VALIDATION FAILED!" -ForegroundColor Red
    exit 1
}
