$ErrorActionPreference='Stop'
# Exercise only the limiter, without starting the server or connecting to storage.
$ast=[Management.Automation.Language.Parser]::ParseFile("$PSScriptRoot/server.ps1",[ref]$null,[ref]$null)
$fn=$ast.Find({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Check-RateLimit'},$true)
. ([scriptblock]::Create($fn.Extent.Text)) # function declaration
function Write-Log {}
$global:RateLimits=@{}
$Request=@{Headers=@{'X-Testing-Bypass-RateLimit'='true'}}
1..100 | ForEach-Object {if (!(Check-RateLimit '::1')) {throw 'Early refusal'}}
if (Check-RateLimit '127.0.0.1') {throw 'Client header disabled throttling'}
'Rate check passed'
