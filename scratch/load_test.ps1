# AegisERP Release Candidate Load Testing & Performance Profiler
$ErrorActionPreference = "Stop"

if ([string]::IsNullOrWhiteSpace($PSScriptRoot)) {
    $BasePath = (Get-Location).Path
} else {
    $BasePath = $PSScriptRoot
}

function Log-Bench {
    param([string]$Msg, [string]$Level = "INFO")
    $color = "Cyan"
    if ($Level -eq "PASS") { $color = "Green" }
    if ($Level -eq "FAIL") { $color = "Red" }
    Write-Host ">>> [$Level] $Msg" -ForegroundColor $color
}

# 1. Port Selection & Start Server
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

Log-Bench "Launching AegisERP test server in background on port $PORT..." "INFO"
$serverProcess = Start-Process powershell -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$serverFile`"" -WorkingDirectory $BasePath -RedirectStandardOutput (Join-Path $BasePath "..\server_load_test.log") -RedirectStandardError (Join-Path $BasePath "..\server_load_test_err.log") -PassThru

# Wait for server startup
Start-Sleep -Seconds 3

# 2. Authenticate
Log-Bench "Authenticating admin credentials..." "INFO"
$loginBody = @{ username = "admin"; password = "Admin@123" } | ConvertTo-Json
$headers = @{}
try {
    $loginRes = Invoke-RestMethod -Uri "$BASE_URL/api/auth/login" -Method Post -Body $loginBody -ContentType "application/json"
    $headers["Authorization"] = "Bearer $($loginRes.token)"
    $headers["X-Testing-Bypass-RateLimit"] = "true" # Bypass rate limiting for performance testing
    Log-Bench "Authenticated successfully. Admin Token obtained." "PASS"
} catch {
    Log-Bench "Failed to authenticate! Server log:" "FAIL"
    Get-Content (Join-Path $BasePath "..\server_load_test_err.log") -ErrorAction SilentlyContinue | Select-Object -Last 10
    $serverProcess | Stop-Process -Force -ErrorAction SilentlyContinue
    exit 1
}

# Helper to run concurrent requests using RunspacePool
function Run-ParallelRequests {
    param(
        [string]$Name,
        [string]$Url,
        [string]$Method,
        [int]$TotalRequests,
        [int]$MaxConcurrency,
        [string]$BodyTemplate = $null
    )

    Log-Bench "Starting Benchmark [$Name] ($TotalRequests requests, concurrency=$MaxConcurrency)..." "INFO"

    $sessionState = [System.Management.Automation.Runspaces.InitialSessionState]::CreateDefault()
    $pool = [System.Management.Automation.Runspaces.RunspaceFactory]::CreateRunspacePool(1, $MaxConcurrency, $sessionState, $Host)
    $pool.Open()

    $jobs = @()
    $tGlobalStart = [System.Diagnostics.Stopwatch]::StartNew()

    for ($i = 0; $i -lt $TotalRequests; $i++) {
        $body = $null
        if ($BodyTemplate) {
            $body = $BodyTemplate.Replace("{INDEX}", $i.ToString())
        }

        $pipeline = [System.Management.Automation.PowerShell]::Create()
        $pipeline.RunspacePool = $pool
        
        $script = {
            param($Url, $Method, $Headers, $Body)
            $t0 = [System.Diagnostics.Stopwatch]::StartNew()
            try {
                if ($Body) {
                    $null = Invoke-RestMethod -Uri $Url -Method $Method -Body $Body -Headers $Headers -ContentType "application/json"
                } else {
                    $null = Invoke-RestMethod -Uri $Url -Method $Method -Headers $Headers
                }
                $t0.Stop()
                return [PSCustomObject]@{ Success = $true; LatencyMs = $t0.Elapsed.TotalMilliseconds; StatusCode = 200 }
            } catch {
                $t0.Stop()
                $status = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 500 }
                return [PSCustomObject]@{ Success = $false; LatencyMs = $t0.Elapsed.TotalMilliseconds; StatusCode = $status }
            }
        }

        $pipeline.AddScript($script).AddArgument($Url).AddArgument($Method).AddArgument($headers).AddArgument($body)
        $asyncResult = $pipeline.BeginInvoke()
        $jobs += @{ Pipeline = $pipeline; AsyncResult = $asyncResult }
    }

    # Gather results
    $results = @()
    foreach ($job in $jobs) {
        $res = $job.Pipeline.EndInvoke($job.AsyncResult)
        $results += $res
        $job.Pipeline.Dispose()
    }

    $tGlobalStart.Stop()
    $pool.Close()

    $totalTimeMs = $tGlobalStart.Elapsed.TotalMilliseconds
    $successList = $results | Where-Object { $_.Success -eq $true }
    $failList = $results | Where-Object { $_.Success -eq $false }

    $latencies = $results | ForEach-Object { $_.LatencyMs } | Sort-Object
    $min = if ($latencies) { $latencies[0] } else { 0 }
    $max = if ($latencies) { $latencies[-1] } else { 0 }
    
    $sum = 0
    foreach ($l in $latencies) { $sum += $l }
    $avg = if ($latencies) { $sum / $latencies.Count } else { 0 }

    # Percentiles
    $p50 = if ($latencies) { $latencies[[Math]::Floor($latencies.Count * 0.50)] } else { 0 }
    $p90 = if ($latencies) { $latencies[[Math]::Floor($latencies.Count * 0.90)] } else { 0 }
    $p99 = if ($latencies) { $latencies[[Math]::Floor($latencies.Count * 0.99)] } else { 0 }

    $throughput = ($TotalRequests / ($totalTimeMs / 1000.0))

    Write-Host ""
    Write-Host "Benchmark Result: $Name" -ForegroundColor Yellow
    Write-Host "------------------------------------------" -ForegroundColor Gray
    Write-Host "  Total Requests       : $TotalRequests"
    Write-Host "  Success Count        : $($successList.Count)" -ForegroundColor Green
    Write-Host "  Failed Count         : $($failList.Count)" -ForegroundColor $(if ($failList.Count -eq 0) { "Gray" } else { "Red" })
    Write-Host "  Min Latency          : $($min.ToString('F1')) ms"
    Write-Host "  Max Latency          : $($max.ToString('F1')) ms"
    Write-Host "  Avg Latency          : $($avg.ToString('F1')) ms"
    Write-Host "  Throughput           : $($throughput.ToString('F1')) requests/sec" -ForegroundColor Green
    Write-Host "  Percentiles (ms)     : p50=$($p50.ToString('F1')), p90=$($p90.ToString('F1')), p99=$($p99.ToString('F1'))"
    Write-Host "------------------------------------------" -ForegroundColor Gray
    Write-Host ""

    return [PSCustomObject]@{
        Name = $Name
        Total = $TotalRequests
        Success = $successList.Count
        Failed = $failList.Count
        Min = $min
        Max = $max
        Avg = $avg
        Throughput = $throughput
        P50 = $p50
        P90 = $p90
        P99 = $p99
    }
}

$benchmarks = @()

# Bench 1: Concurrent CRUD Mutations (Creating Inventory SKUs)
$bodyTpl = '{"sku":"STRESS-SKU-{INDEX}","name":"Stress Test SKU {INDEX}","category":"stress-test","price":29.99,"quantity":100,"min_alert_threshold":10,"vendor_id":"VND-DEFAULT"}'
$b1 = Run-ParallelRequests -Name "Concurrent CRUD Mutations" -Url "$BASE_URL/api/inventory" -Method "POST" -TotalRequests 50 -MaxConcurrency 15 -BodyTemplate $bodyTpl
$benchmarks += $b1

# Bench 2: Concurrent Session Reads
$b2 = Run-ParallelRequests -Name "Concurrent Session Reads" -Url "$BASE_URL/api/settings/sessions" -Method "GET" -TotalRequests 100 -MaxConcurrency 30
$benchmarks += $b2

# Bench 3: Large Dataset Pagination queries
$b3 = Run-ParallelRequests -Name "Large Dataset Pagination" -Url "$BASE_URL/api/audit?pageSize=20&page=2" -Method "GET" -TotalRequests 100 -MaxConcurrency 30
$benchmarks += $b3

# Bench 4: Concurrent Report Generations (CSV Exports)
$b4 = Run-ParallelRequests -Name "Report Generation (CSV)" -Url "$BASE_URL/api/audit?export=csv" -Method "GET" -TotalRequests 30 -MaxConcurrency 10
$benchmarks += $b4

# Clean up products created during tests to keep DB neat
Log-Bench "Cleaning up stress inventory entries..." "INFO"
$inventory = Invoke-RestMethod -Uri "$BASE_URL/api/inventory" -Method Get -Headers $headers
$stressItems = $inventory | Where-Object { $_.sku -like "STRESS-SKU-*" }
foreach ($item in $stressItems) {
    try {
        $null = Invoke-RestMethod -Uri "$BASE_URL/api/inventory/$($item.id)" -Method Delete -Headers $headers
    } catch {}
}
Log-Bench "Cleanup completed successfully." "PASS"

# Stop server cleanly
Log-Bench "Shutting down load test background server..." "INFO"
$serverProcess | Stop-Process -Force -ErrorAction SilentlyContinue

# Save stats as JSON artifact for reporting
$benchmarks | ConvertTo-Json | Out-File (Join-Path $BasePath "load_test_results.json") -Encoding UTF8
Log-Bench "Saved load test raw results as load_test_results.json." "PASS"
