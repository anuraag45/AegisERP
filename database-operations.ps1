function New-DatabaseConnection {
    $builder=[Npgsql.NpgsqlConnectionStringBuilder]::new()
    $builder['Host']=$env:AEGIS_PG_HOST ?? '127.0.0.1'
    $builder['Port']=[int]($env:AEGIS_PG_PORT ?? 5432)
    $builder['Database']=$env:AEGIS_PG_DATABASE ?? 'aegis'
    $builder['Username']=$env:AEGIS_PG_USER ?? 'postgres'
    if ($env:AEGIS_PG_PASSWORD) {$builder['Password']=$env:AEGIS_PG_PASSWORD}
    elseif ($builder.Host -notin 'localhost','127.0.0.1','::1') {throw 'Remote database requires a password'}
    $schema=$env:AEGIS_SCHEMA ?? 'public'
    if ($schema -cnotmatch '^[a-z][a-z0-9_]{0,48}$') {throw 'Invalid database schema'}
    $builder['Search Path']=$schema
    $builder['Timezone']='UTC'
    $builder['Command Timeout']=15
    return [Npgsql.NpgsqlConnection]::new($builder.ConnectionString)
}

function Invoke-OrderSQL($sql,$values=@{},[switch]$Query) {
    $cmd=$global:Repo.CurrentConnection.CreateCommand()
    try {
        $cmd.Transaction=$global:Repo.CurrentTransaction
        $cmd.CommandText=$sql
        foreach ($k in $values.Keys) {$null=$cmd.Parameters.AddWithValue($k,$values[$k])}
        if (!$Query) {return $cmd.ExecuteNonQuery()}
        $reader=$cmd.ExecuteReader()
        try {
            while ($reader.Read()) {
                $row=[ordered]@{}
                for ($i=0;$i -lt $reader.FieldCount;$i++) {
                    if (!$reader.IsDBNull($i)) {$row[$reader.GetName($i)]=$reader[$i]}
                }
                [pscustomobject]$row
            }
        } finally {$reader.Dispose()}
    } finally {$cmd.Dispose()}
}

function Read-Orders($tenant) {
    Invoke-OrderSQL @"
SELECT o.id::text, i.sku, o.product_id AS product, COALESCE(o.customer_id,o.vendor_id) AS party,
CASE WHEN o.customer_id IS NULL THEN 'reorder' ELSE 'sale' END AS kind, o.units,
o.previous_qty AS before, o.next_qty AS after, o.unit_price AS "unitPrice",
CASE WHEN o.completed_at IS NULL THEN 'pending' ELSE 'complete' END AS status,
o.created_by AS "createdBy", o.created_at AS "createdAt",o.receipt::text,
o.completed_by AS "completedBy", o.completed_at AS "completedAt"
FROM operations_orders o JOIN inventory i ON i.id=o.product_id
WHERE o.tenant_id=@tenant ORDER BY o.created_at,o.id
"@ @{tenant=$tenant} -Query
}

function Save-OrderChange($item,$change,$tool,$uid,$tenant,$id) {
    $argsMap=@{item=$item.id;tenant=$tenant;old=[int]$change.before;next=[int]$change.after;uid=$uid;id=[guid]$id}
    $n=Invoke-OrderSQL 'UPDATE inventory SET quantity=@next WHERE id=@item AND tenant_id=@tenant AND quantity=@old' $argsMap
    if ($n -ne 1) {throw 'stale'}
    if ($tool -eq 'receive') {
        $argsMap.orderId=[guid]$change.id
        $n=Invoke-OrderSQL 'UPDATE operations_orders SET previous_qty=@old,next_qty=@next,receipt=@id,completed_by=@uid,completed_at=now() WHERE id=@orderId AND tenant_id=@tenant AND product_id=@item AND completed_at IS NULL' $argsMap
    } else {
        $argsMap.party=$change.party
        $argsMap.units=[int]$change.units
        $argsMap.price=[decimal]$item.price
        $fields=if ($tool -eq 'sale') {'customer_id,completed_by,completed_at'} else {'vendor_id'}
        $params=if ($tool -eq 'sale') {'@party,@uid,now()'} else {'@party'}
        $n=Invoke-OrderSQL "INSERT INTO operations_orders (id,tenant_id,product_id,previous_qty,next_qty,created_by,units,unit_price,$fields) VALUES (@id,@tenant,@item,@old,@next,@uid,@units,@price,$params)" $argsMap
    }
    if ($n -ne 1) {throw 'stale'}
}
