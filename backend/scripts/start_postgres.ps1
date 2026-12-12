. (Join-Path $PSScriptRoot 'postgres_common.ps1')

try {
    $cfg = Resolve-PostgresConfig
}
catch {
    Write-Error $_.Exception.Message
    exit 1
}

$logParent = Split-Path -Parent $cfg.LogFile
if (-not [string]::IsNullOrWhiteSpace($logParent) -and -not (Test-Path -LiteralPath $logParent -PathType Container)) {
    New-Item -ItemType Directory -Path $logParent -Force | Out-Null
}

$null = & $cfg.PgCtl -D $cfg.DataDir status 2>&1
if ($LASTEXITCODE -eq 0) {
    Write-Output "PostgreSQL is already running ($($cfg.DataDir))."
    exit 0
}

& $cfg.PgCtl -D $cfg.DataDir -l $cfg.LogFile -o "-h $($cfg.Host) -p $($cfg.Port)" start
if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}
