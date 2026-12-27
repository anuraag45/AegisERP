$ErrorActionPreference='Stop'
# Exercise the preflight only, never load server.ps1 or the legacy suite.
. "$PSScriptRoot/test-guard.ps1"
$target='aegis_test_'+[guid]::NewGuid().ToString('N')
$dir=New-Item -ItemType Directory -Path ([IO.Path]::Combine([IO.Path]::GetTempPath(),$target))
$env:AEGIS_PG_DATABASE=$target
$env:AEGIS_PG_HOST='127.0.0.1'
$env:AEGIS_PG_PORT='5432'
$env:AEGIS_DATA=$dir.FullName
$env:AEGIS_SCHEMA=$null
function Assert-Refused($reason,$action) {
    try { & $action } catch { if ($_.Exception.Message -eq $reason) {return}; throw }
    throw "Missing refusal: $reason"
}
Assert-Refused 'Explicit opt-in required' { Assert-TestTarget $false { throw 'unexpected database access' } }
Assert-Refused 'Disposable directory marker required' { Assert-TestTarget $true { throw 'unexpected database access' } }
Set-Content -LiteralPath "$dir/.aegis-disposable" -Value $target
Assert-Refused 'Disposable database marker required' { Assert-TestTarget $true { 'other' } }
Assert-TestTarget $true { $target }
$env:AEGIS_PG_HOST='example.invalid'
Assert-Refused 'Explicit local test database required' { Assert-TestTarget $true { $target } }
$env:AEGIS_PG_HOST='127.0.0.1'
$env:AEGIS_PG_DATABASE='aegis'
Assert-Refused 'Explicit local test database required' { Assert-TestTarget $true { $target } }
'6 preflight checks passed'
