# Compare the actual application prompt against the same cases one at a time.
param([ValidateSet("development","holdout")][string]$Split="development")
$ErrorActionPreference='Stop'
. "$PSScriptRoot/operations.ps1"
if (!([uri]$env:AEGIS_AI_URL).IsLoopback -or !$env:AEGIS_AI_MODEL) {throw 'Local inference required'}
$file=if ($Split -eq 'holdout') {'holdout.csv'} else {'scenarios.csv'}
$cases=Import-Csv "$PSScriptRoot/$file"
if ($cases.Count -ne 100 -or ($cases.question|Sort-Object -Unique).Count -ne 100) {throw 'Unexpected cases'}
$random=[random]::new(6731)
$cases=@($cases|Sort-Object {$random.Next()})
function Measure-Choice($choice,$case,$failure) {
    $reason=if ($failure) {$failure}
    elseif ($choice.tool -cne $case.tool) {'wrong_tool'}
    elseif ([string]$choice.sku -cne $case.sku) {'wrong_sku'}
    else {'ok'}
    return @{tool=$choice.tool;sku=$choice.sku;category=$reason}
}
$results=@()
foreach ($case in $cases) {
    $model=$hybrid=$failure=$null
    $watch=[diagnostics.stopwatch]::StartNew()
    try {$model=Get-ModelPlan $case.question}
    catch {$failure=if ($_.Exception.Message -in 'missing_sku','invalid_plan','provider_failure') {$_.Exception.Message} else {'error'}}
    $modelMs=$watch.ElapsedMilliseconds
    $raw=Measure-Choice $model $case $failure
    if ($model) {
        try {$hybrid=Resolve-Intent $case.question $model}
        catch {$failure=if ($_.Exception.Message -in 'missing_sku','invalid_plan') {$_.Exception.Message} else {'error'}}
    }
    $ms=$watch.ElapsedMilliseconds
    $results+=@{question=$case.question;expected=$case.tool;expectedSku=$case.sku;modelOnly=$raw;hybrid=(Measure-Choice $hybrid $case $failure);modelMs=$modelMs;ms=$ms}
    if ($results.Count % 5 -eq 0) {
        $summary=@{split=$Split;model=$env:AEGIS_AI_MODEL;batchSize=1;total=$results.Count;cases=$results;meanMs=($results.ms|Measure-Object -Average).Average}
        foreach ($mode in 'modelOnly','hybrid') {
            $counts=@{}
            foreach ($group in $results|Group-Object expected) {
                $counts[$group.Name]=@{total=$group.Count;correct=@($group.Group.$mode|Where-Object category -eq 'ok').Count}
            }
            $failures=@{}
            foreach ($group in $results.$mode|Group-Object category) {$failures[$group.Name]=$group.Count}
            $summary[$mode]=@{correct=@($results.$mode|Where-Object category -eq 'ok').Count;distribution=$failures;categories=$counts;abstentions=@($results.$mode|Where-Object tool -eq 'abstain').Count}
        }
        $summary | ConvertTo-Json -Depth 8 | Set-Content "$PSScriptRoot/individual-$Split.json"
        "$Split $($results.Count) completed"
    }
}
