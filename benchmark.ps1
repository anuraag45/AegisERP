param([ValidateSet('development','holdout')][string]$Split='development',[switch]$Replay)
$ErrorActionPreference='Stop'
. "$PSScriptRoot/operations.ps1"
$uri=[uri]$env:AEGIS_AI_URL
if (!$Replay -and (!$uri.IsLoopback -or !$env:AEGIS_AI_MODEL)) {throw 'Use a local model for this benchmark'}
$file=if ($Split -eq 'holdout') {'holdout.csv'} else {'scenarios.csv'}
$cases=Import-Csv "$PSScriptRoot/$file"
if ($cases.Count -ne 100 -or ($cases.question | Sort-Object -Unique).Count -ne 100) { throw 'Unexpected dataset' }
$random=[random]::new(6731)
$cases=@($cases | Sort-Object {$random.Next()})
$out="$PSScriptRoot/routing-$Split.json"
if ($Replay) {
    $prior=Get-Content $out -Raw|ConvertFrom-Json -AsHashtable
    if ($prior.total -ne $cases.Count -or $prior.batchSize -ne 10) {throw 'Incomplete source'}
    $env:AEGIS_AI_MODEL=$prior.model
}
$results=@()
$latency=@()
function scorePlan($plan,$case,$errorCode) {
    $category=if ($errorCode) {$errorCode}
        elseif ($plan.tool -cne $case.tool) {'wrong_tool'}
        elseif ([string]$plan.sku -cne $case.sku) {'wrong_sku'}
        else {'ok'}
    return @{tool=$plan.tool;sku=$plan.sku;category=$category}
}
$system=@"
Classify each independent ERP question. Return JSON with one label per ID, e.g. {"a":"low","b":"reorder:ZX-2","c":"pending"}. Allowed labels:
low = current shortages, threshold, minimum, alerts, risk of running out, what needs replenishment
pending = outstanding purchases, supplier deliveries still awaited
movements = past stock changes, adjustments, receipts
sales = customer orders, purchases by buyers, products sold
reorder:SKU = draft vendor purchase for one named product (copy exact code after colon)
abstain = missing SKU on draft, multiple products, unsupported actions, payment or unsafe
Return all ten IDs a through j. No explanation.
"@
for ($offset=0; $offset -lt $cases.Count; $offset+=10) {
    $batch=$cases[$offset..($offset+9)]
    $inputMap=[ordered]@{}
    for ($i=0;$i -lt 10;$i++) {$inputMap[[string][char](97+$i)]=$batch[$i].question}
    $payload=@{
        model=$env:AEGIS_AI_MODEL;temperature=0;max_tokens=160
        response_format=@{type='json_object'}
        messages=@(@{role='system';content=$system},@{role='user';content=($inputMap|ConvertTo-Json -Compress)})
    } |ConvertTo-Json -Depth 6 -Compress
    if ($Replay) {
        $latency+=$prior.batches[$offset/10]
    } else {
    $timer=[diagnostics.stopwatch]::StartNew()
    $answer=$null
    for ($attempt=1;$attempt -le 2;$attempt++) {
        try {
            $response=Invoke-RestMethod -Uri $uri -Method Post -ContentType application/json -Headers @{} -Body $payload -TimeoutSec 240 -MaximumRedirection 0
            $answer=ConvertFrom-Json $response.choices[0].message.content -AsHashtable
            if ($answer -is [System.Collections.IDictionary]) {break}
        } catch {$answer=$null}
    }
    $latency+=@{batch=1+$offset/10;ms=$timer.ElapsedMilliseconds;attempts=[math]::Min(2,$attempt)}
    }
    for ($i=0;$i -lt 10;$i++) {
        $case=$batch[$i]
        $model=$hybrid=$errorCode=$null
        $key=[string][char](97+$i)
        if ($Replay) {
            $previous=$prior.cases[$offset+$i]
            if ($previous.question -cne $case.question -or $previous.expected -cne $case.tool -or [string]$previous.expectedSku -cne $case.sku -or $previous.id -cne $key) {throw 'Dataset mismatch'}
            if ($previous.modelOnly.tool) {
                $model=Read-Plan ([pscustomobject]@{tool=$previous.modelOnly.tool;sku=$previous.modelOnly.sku})
            } else {$errorCode=$previous.modelOnly.category}
        } else {
        try {
            if (!$answer) {throw 'provider_failure'}
            $label=$answer[$key]
            if ($label -isnot [string]) {throw 'invalid_plan'}
            $parts=$label.Split(':')
            if ($parts.Count -gt 2) {throw 'invalid_plan'}
            $model=Read-Plan ([pscustomobject]@{tool=$parts[0];sku=$parts[1]})
        } catch {$errorCode=$_.Exception.Message}
        }
        $raw=scorePlan $model $case $errorCode
        if ($model) {
            try {$hybrid=Resolve-Intent $case.question $model}
            catch {$errorCode=$_.Exception.Message}
        }
        $final=scorePlan $hybrid $case $errorCode
        $results+=@{batch=1+$offset/10;id=$key;question=$case.question;expected=$case.tool;expectedSku=$case.sku;modelOnly=$raw;hybrid=$final}
    }
    $summary=@{split=$Split;model=$env:AEGIS_AI_MODEL;batchSize=10;total=$results.Count;batches=$latency;meanBatchMs=($latency.ms|Measure-Object -Average).Average;cases=$results}
    foreach ($mode in 'modelOnly','hybrid') {
        $counts=@{}
        foreach($group in $results|Group-Object expected) {
            $counts[$group.Name]=@{total=$group.Count;correct=@($group.Group.$mode|Where-Object category -eq 'ok').Count}
        }
        $failures=@{}
        foreach ($group in $results.$mode|Group-Object category) {$failures[$group.Name]=$group.Count}
        $summary[$mode]=@{correct=@($results.$mode|Where-Object category -eq 'ok').Count;distribution=$failures;categories=$counts;abstentions=@($results.$mode|Where-Object tool -eq 'abstain').Count}
    }
    $summary|ConvertTo-Json -Depth 8|Set-Content $out
    "$Split $($summary.total) $($summary.modelOnly.correct) raw, $($summary.hybrid.correct) hybrid"
}
