function Read-DatabaseMarker {
    foreach ($name in 'Microsoft.Extensions.DependencyInjection.Abstractions','Microsoft.Extensions.Logging.Abstractions','Npgsql') {
        [void][Reflection.Assembly]::LoadFrom("$PSScriptRoot/.drivers/$name.dll")
    }
    . "$PSScriptRoot/database-operations.ps1"
    $connection = New-DatabaseConnection
    try {
        $connection.Open()
        $command = $connection.CreateCommand()
        $command.CommandText = "SELECT shobj_description(oid, 'pg_database') FROM pg_database WHERE datname=current_database() AND inet_server_addr() = '127.0.0.1'::inet"
        return $command.ExecuteScalar()
    } catch { throw 'Cannot verify disposable local database' }
    finally { $connection.Dispose() }
}

function Assert-TestTarget([bool]$OptIn, [scriptblock]$ReadMarker = { Read-DatabaseMarker }) {
    if (!$OptIn) {throw 'Explicit opt-in required'}
    $name = $env:AEGIS_PG_DATABASE
    if ($name -cnotmatch '\Aaegis_test_[0-9a-f]{32}\z' -or $env:AEGIS_PG_HOST -cne '127.0.0.1' -or
        $env:AEGIS_PG_PORT -notmatch '\A[0-9]{1,5}\z' -or $env:AEGIS_SCHEMA) {
        throw 'Explicit local test database required'
    }
    $path = $env:AEGIS_DATA
    if (!$path -or ![IO.Path]::IsPathFullyQualified($path) -or $path.StartsWith('\\') -or
        [Management.Automation.WildcardPattern]::ContainsWildcardCharacters($path)) {throw 'Invalid test path'}
    $directory = Get-Item -LiteralPath $path -Force -ErrorAction Stop
    if (!$directory.PSIsContainer -or $directory.Name -cne $name) {throw 'Invalid test path'}
    for ($parent=$directory; $parent; $parent=$parent.Parent) {
        if ($parent.Attributes -band [IO.FileAttributes]::ReparsePoint) {throw 'Linked path refused'}
    }
    $files = @(Get-ChildItem -LiteralPath $path -Force -ErrorAction Stop)
    if ($files.Count -ne 1 -or $files[0].Name -cne '.aegis-disposable' -or $files[0].PSIsContainer -or
        ($files[0].Attributes -band [IO.FileAttributes]::ReparsePoint) -or
        [IO.File]::ReadAllText($files[0].FullName).Trim() -cne $name) {throw 'Disposable directory marker required'}
    if ([string](& $ReadMarker) -cne $name) {throw 'Disposable database marker required'}
}
