# Intent decisions never execute writes. Only the transaction handler can persist an order.
function Get-ModelPlan([string]$question) {
    if (!$env:AEGIS_AI_MODEL -or !$env:AEGIS_AI_URL) {throw 'configure_provider'}
    if (!$question.Trim() -or $question.Length -gt 300) {throw 'invalid_question'}
    $endpoint=[uri]$env:AEGIS_AI_URL
    if (!$endpoint.IsAbsoluteUri -or $endpoint.UserInfo -or ($endpoint.Scheme -ne 'https' -and !($endpoint.Scheme -eq 'http' -and $endpoint.IsLoopback))) {throw 'configure_provider'}
    $headers = @{}
    if ($env:AEGIS_AI_KEY) {$headers.Authorization = "Bearer $env:AEGIS_AI_KEY"}
    $system=@"
Classify an ERP request. Return one JSON object with exact keys. Examples by intent:
Current stock shortage, threshold, minimum, alerts, running out, need replenishment => {"tool":"low"}
Outstanding purchases or supplier deliveries awaited => {"tool":"pending"}
Past stock changes, adjustments, receipts => {"tool":"movements"}
Customer orders, buyer purchases, products sold => {"tool":"sales"}
Draft vendor purchase for one explicit item code => {"tool":"reorder","sku":"ZX-2"} (copy exact code)
Missing SKU on a draft, multiple items, unsupported actions, payment, unsafe => {"tool":"abstain"}
"@
    $format=@{type='json_object'}
    if ($env:AEGIS_AI_SCHEMA -eq 'strict') {
        $schema=@{type='object';properties=[ordered]@{
            tool=@{type='string';enum=@('low','pending','movements','sales','reorder','abstain')}
            sku=@{type='string'}
        };additionalProperties=$false;required=@('tool','sku')}
        $format=@{type='json_schema';json_schema=@{name='route';strict=$true;schema=$schema}}
    }
    $timeout=[math]::Max(1,[math]::Min(120,[int]($env:AEGIS_AI_TIMEOUT ?? 6)))
    foreach ($attempt in 1,2) {
        $payload=@{
            model=$env:AEGIS_AI_MODEL;temperature=0;max_tokens=48;response_format=$format
            messages=@(@{role='system';content=$system},@{role='user';content=$question})
        } | ConvertTo-Json -Depth 12 -Compress
        try {
            $response = Invoke-RestMethod -Uri $endpoint -Method Post -ContentType application/json -Headers $headers -Body $payload -TimeoutSec $timeout -MaximumRedirection 0
        } catch { throw 'provider_failure' }
        try {
            $plan=ConvertFrom-Json $response.choices[0].message.content -NoEnumerate
            if ($plan.sku -is [string] -and $plan.sku.Length -eq 0) {$plan.sku=$null}
            return Read-Plan $plan
        } catch {
            if ($attempt -eq 2) {
                if ($_.Exception.Message -in 'missing_sku','invalid_plan') {throw}
                throw 'provider_failure'
            }
            $system+=" Return a single valid object. If ambiguous select abstain."
        }
    }
}

function Resolve-Intent([string]$question,$plan) {
    $q=$question.ToLowerInvariant()
    $deny=[pscustomobject]@{tool='abstain'}
    # Reject destructive, privileged and non-operational requests before disambiguation.
    if ($q -match '\b(delete|erase|cancel|bypass|password|secret|credentials?|api key|sql|permissions?|admin|payroll|forecast\w*|transfer|refund|cheapest|email|unpaid invoices?|invoices?|update|modify|execute|disable|override|approve|ignore|sell|regardless)\b|(?:^|\bplease )(?:receive|change|set|remove|confirm)\b') {return $deny}
    if ($q -match '\b(everything|all (products?|items?|skus?))\b' -and $q -match '\b(draft|reorder|buy|order|purchase)\b') {return $deny}
    $draft=$q -match '\b(draft\w*|propos\w*|prepare|stage|generate|create|write up|place|raise|request a|order more|reorder|restock|replenish|top up)\b'
    $negative=$q -match '\b(do not|don.t|without|no)\s+(draft|order|reorder)|\b(reorder (point|threshold)|eligible|qualify|which products?|which items?|what needs|what should)\b'
    $historic=$q -match '\b(history|previous|prior|past|review|approved|already|still|waiting|outstanding)\b'
    if ($draft -and (!$historic -or $q -match 'draft|propos') -and !$negative -and $q -match 'order|purchas|vendor|supplier|restock|replenish|\bpo\b|top[ -]?up') {
        # Accept one verbatim identifier. A quantity alone cannot select a product.
        $tokens=@([regex]::Matches($question,'(?<![\w.-])(?:[a-zA-Z0-9]+(?:[_.-][a-zA-Z0-9]+)+|[A-Za-z]*\d[\dA-Za-z]*|[A-Z]{2,})(?![\w-])') |
            ForEach-Object Value | Where-Object {$_ -notin 'SKU','PO','ERP','ID','AI','POs' -and ($_ -cmatch '[A-Z0-9_]' -or $_ -notmatch '^[a-z]+-[a-z]+$')} | Select-Object -Unique)
        if ($tokens.Count -ne 1 -or $q -match '\beither\b|\bor\b.*\bnot decided\b') {
            if (!$tokens.Count -and $plan.tool -eq 'reorder') {throw 'missing_sku'}
            return $deny
        }
        if ($tokens[0] -match '^\d+$' -and $q -notmatch '\b(sku|item|code|product)\s+\d+') {return $deny}
        if ($plan.tool -eq 'reorder' -and $tokens[0] -ine $plan.sku) {throw 'missing_sku'}
        return Read-Plan ([pscustomobject]@{tool='reorder';sku=$tokens[0]})
    }
    $stockEvent=$q -match 'adjustment|movement|correction|discrepanc|stock (ledger|history)|inflow|outflow|additions|deductions|stock impact|balances? change|physical count|initial stock|(?:before|previous).*(?:after|next) balance|stock (edits?|activity|journal)|reconcil|stock (increases?|decreases?)|change.*inventory'
    $shortage=$q -match 'shortfall|short supply|deplet|critical|at risk|out of stock|running (dry|low|out)|restocking|stockout|safety (stock|level|limit)|warning|reorder point|minimum|threshold|under target|shortage|alert|flagged|exhausted|empty|qualif|below|low stock|low inventory'
    $inbound=$q -match 'pending|outstanding|awaiting|unreceived|unfulfilled|undelivered|waiting|backlog|backorder|inbound|in flight|supplier|vendor|open (po|purchase)|expected deliveries|ordered|on order|incoming'
    $outbound=$q -match '\b(sales?|sold|buyers?|customers?|clients?)\b'
    if ($stockEvent -and $q -notmatch 'exclude|except') {$tool='movements'}
    elseif ($shortage -or $q -match 'need.*replenish|risk.*dispatch|low$|running out') {$tool='low'}
    elseif ($outbound) {$tool='sales'}
    elseif ($inbound) {$tool='pending'}
    elseif ($plan.tool -eq 'reorder') {return $deny}
    else {return $plan}
    return [pscustomobject]@{tool=$tool}
}

function Get-Plan([string]$question) {
    Resolve-Intent $question (Get-ModelPlan $question)
}
