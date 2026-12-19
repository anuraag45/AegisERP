$ErrorActionPreference='Stop'
$dir=Join-Path $PSScriptRoot '.drivers'
$null=New-Item $dir -ItemType Directory -Force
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
}
