param([ValidateRange(1,110)][int]$Limit=10)
$ErrorActionPreference='Stop'
. "$PSScriptRoot/operations.ps1"
if (!$env:AEGIS_AI_URL -or !$env:AEGIS_AI_MODEL) {throw 'Configure AI endpoint and model'}
$cases = Import-Csv "$PSScriptRoot/scenarios.csv" | Select-Object -First $Limit
$results = @()
foreach ($case in $cases) {
    $timer=[diagnostics.stopwatch]::StartNew()
    $plan=$null
    $category='ok'
    try {
        $plan=Get-Plan $case.question
        if ($plan.tool -cne $case.tool) {$category='wrong_tool'}
        elseif ([string]$plan.sku -cne $case.sku) {$category='wrong_sku'}
    } catch {
        $category=if ($_.Exception.Message -in 'missing_sku','provider_failure','invalid_plan') {$_.Exception.Message} else {'error'}
        if ($case.tool -eq 'abstain' -and $category -in 'missing_sku','invalid_plan') {$category='ok'}
    }
    $results+=@{question=$case.question;expected=$case.tool;tool=$plan.tool;sku=$plan.sku;ms=$timer.ElapsedMilliseconds;category=$category}
    $ok=@($results|Where-Object category -eq ok).Count
    $summary=@{mode='Live tool and argument selection';model=$env:AEGIS_AI_MODEL;total=$results.Count;correct=$ok;accuracy=$ok/$results.Count;meanMs=($results.ms|Measure-Object -Average).Average;cases=$results}
    $summary|ConvertTo-Json -Depth 6|Set-Content "$PSScriptRoot/live-results.json"
    if ($category -eq 'provider_failure') { break }
}
$summary | Select-Object model,total,correct,accuracy,meanMs
