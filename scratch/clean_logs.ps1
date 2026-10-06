$path = "database/app_data/audit_logs.json"
if (Test-Path $path) {
    $content = Get-Content $path -Raw -Encoding UTF8
    $logs = @(ConvertFrom-Json $content | ForEach-Object { $_ })
    Write-Host "Current logs count (flattened): $($logs.Count)"
    if ($logs.Count -gt 193) {
        $cleanLogs = $logs | Select-Object -First 193
        $json = ConvertTo-Json @($cleanLogs) -Depth 10
        [System.IO.File]::WriteAllText($path, $json, [System.Text.Encoding]::UTF8)
        Write-Host "Cleaned up audit_logs.json to 193 elements."
    }
}
$bakPath = "database/app_data/audit_logs.bak"
if (Test-Path $bakPath) {
    Remove-Item $bakPath -Force
    Write-Host "Removed audit_logs.bak."
}
