# Live production adapter on one question per class. No confirmation requests are sent.
$ErrorActionPreference='Stop'
if (!([uri]$env:AEGIS_AI_URL).IsLoopback) {throw 'Use local inference only'}
$env:AEGIS_STORAGE_ENGINE='postgres'
$env:AEGIS_SCHEMA='test_'+[guid]::NewGuid().ToString('N')
$env:AEGIS_INITIAL_PASSWORD=[guid]::NewGuid().ToString()
$env:AEGIS_DATA=Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid())
$global:AegisTestContext=$true
. "$PSScriptRoot/server.ps1"
Initialize-Database
$admin=Get-Collection users
$s=@{userId=$admin.id;username='admin';tenantId='tenant-default'}
$null=Save-Collection vendors @([pscustomobject]@{id='v1';tenantId=$s.tenantId;name='Synthetic'})
$null=Save-Collection inventory @([pscustomobject]@{id='1';name='Bearing';sku='BRG-204';quantity=2;min_alert_threshold=5;price=9;vendor_id='v1';tenantId=$s.tenantId})
$interpreter=${function:Get-ModelPlan}
function Get-ModelPlan([string]$question){
    $script:prediction=& $interpreter $question
    return $script:prediction
}
$results=@()
$cases=Import-Csv "$PSScriptRoot/scenarios.csv"|Group-Object tool|ForEach-Object {$_.Group[0]}
foreach($case in $cases) {
    $script:prediction=$null
    $answer=$null
    $failure=$null
    $timer=[diagnostics.stopwatch]::StartNew()
    try {$answer=Invoke-Operations $s ([pscustomobject]@{action='ask';question=$case.question}) localhost}
    catch {$failure=if ($_.Exception.Message -cmatch '^[a-z_]+$') {$_.Exception.Message} else {'failure'}}
    $elapsed=$timer.ElapsedMilliseconds
    $count=New-DatabaseConnection
    try {
        $count.Open()
        $cmd=$count.CreateCommand()
        $cmd.CommandText='SELECT count(*) FROM operations_orders'
        if ($cmd.ExecuteScalar() -ne 0 -or (Get-Collection inventory).quantity -ne 2) {throw 'Unexpected business write'}
    } finally {$count.Dispose()}
    $results+=@{question=$case.question;expected=$case.tool;expectedSku=$case.sku;ms=$elapsed;error=$failure;modelTool=$prediction.tool;modelSku=$prediction.sku;hybridTool=$answer.tool;hybridSku=$answer.proposal.sku;modelCorrect=($prediction.tool -ceq $case.tool -and [string]$prediction.sku -ceq $case.sku);hybridCorrect=($answer.tool -ceq $case.tool -and [string]$answer.proposal.sku -ceq $case.sku)}
    @{model=$env:AEGIS_AI_MODEL;cases=$results;total=$results.Count;unintendedBusinessWrites=0;modelCorrect=@($results|Where-Object modelCorrect).Count;hybridCorrect=@($results|Where-Object hybridCorrect).Count;meanMs=($results.ms|Measure-Object -Average).Average}|ConvertTo-Json -Depth 6|Set-Content "$PSScriptRoot/single-results.json"
}
