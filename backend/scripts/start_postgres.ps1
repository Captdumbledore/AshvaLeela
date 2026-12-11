$pgBase = 'C:\Users\Demo\AppData\Local\Programs\PostgreSQL\16'
$dataDir = Join-Path $pgBase 'data'
$logFile = Join-Path $pgBase 'postgres.log'
$pgCtl = Join-Path $pgBase 'bin\pg_ctl.exe'

if (-not (Test-Path $pgCtl)) {
    throw "PostgreSQL binaries not found at $pgBase"
}

$status = & $pgCtl -D $dataDir status 2>&1
if ($LASTEXITCODE -eq 0) {
    Write-Output "PostgreSQL is already running."
    exit 0
}

& $pgCtl -D $dataDir -l $logFile -o "-h 127.0.0.1 -p 5432" start
