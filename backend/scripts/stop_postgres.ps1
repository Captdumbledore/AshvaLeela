. (Join-Path $PSScriptRoot 'postgres_common.ps1')

try {
    $cfg = Resolve-PostgresConfig
}
catch {
    Write-Error $_.Exception.Message
    exit 1
}

$null = & $cfg.PgCtl -D $cfg.DataDir status 2>&1
if ($LASTEXITCODE -ne 0) {
    Write-Output "PostgreSQL is already stopped ($($cfg.DataDir))."
    exit 0
}

& $cfg.PgCtl -D $cfg.DataDir stop -m fast
if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}
