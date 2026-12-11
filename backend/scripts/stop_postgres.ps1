$pgBase = 'C:\Users\Demo\AppData\Local\Programs\PostgreSQL\16'
$dataDir = Join-Path $pgBase 'data'
$pgCtl = Join-Path $pgBase 'bin\pg_ctl.exe'

& $pgCtl -D $dataDir stop -m fast
