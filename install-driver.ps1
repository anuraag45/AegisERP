$ErrorActionPreference='Stop'
$dir=Join-Path $PSScriptRoot '.drivers'
$null=New-Item $dir -ItemType Directory -Force
if ($PSVersionTable.PSVersion -lt [version]'7.6') { throw 'Use PowerShell 7.6 or newer' }
$hashes=@{
    'Microsoft.Extensions.DependencyInjection.Abstractions'='354A07A82F8637016FEAB9AEB2B0EBF89700C2CBA013B78E778A60D19E76B5E2'
    'Microsoft.Extensions.Logging.Abstractions'='8C1FA71CA7A7BFCB07C92E81367ABDA29D6B5C272DDC9C2FAABC64114206A8D3'
    'Npgsql'='8E8E3AB73FBB8A424BE58647427F82172D7894A75B7EA12E374CDE5C38D71BEB'
}
foreach ($name in 'Microsoft.Extensions.DependencyInjection.Abstractions','Microsoft.Extensions.Logging.Abstractions','Npgsql') {
    $id=$name.ToLowerInvariant()
    $version='10.0.4'
    $file="$dir/$id.zip"
    Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/$id/$version/$id.$version.nupkg" -OutFile $file
    $zip=[IO.Compression.ZipFile]::OpenRead($file)
    try {
        $entry=$zip.GetEntry("lib/net10.0/$name.dll")
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,"$dir/$name.dll",$true)
    } finally {$zip.Dispose()}
    if ((Get-FileHash "$dir/$name.dll").Hash -ne $hashes[$name]) {throw "Checksum mismatch for $name"}
}
