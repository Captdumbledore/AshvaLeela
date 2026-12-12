function Resolve-PostgresConfig {
    <#
    .SYNOPSIS
    Resolves portable PostgreSQL executable, data directory, log file, host, and port paths.
    #>
    $scriptDir = $PSScriptRoot
    $backendDir = Split-Path -Parent $scriptDir
    $repoRoot = Split-Path -Parent $backendDir

    $pgCtl = $null
    if (-not [string]::IsNullOrWhiteSpace($env:POSTGRES_BIN_DIR)) {
        $pgCtl = Join-Path $env:POSTGRES_BIN_DIR 'pg_ctl.exe'
        if (-not (Test-Path -LiteralPath $pgCtl -PathType Leaf)) {
            throw "PostgreSQL binary not found at '$pgCtl' (from POSTGRES_BIN_DIR)."
        }
    }
    elseif (-not [string]::IsNullOrWhiteSpace($env:POSTGRES_HOME)) {
        $pgCtl = Join-Path $env:POSTGRES_HOME 'bin\pg_ctl.exe'
        if (-not (Test-Path -LiteralPath $pgCtl -PathType Leaf)) {
            throw "PostgreSQL binary not found at '$pgCtl' (from POSTGRES_HOME)."
        }
    }
    else {
        $cmd = Get-Command 'pg_ctl.exe' -ErrorAction SilentlyContinue
        if ($cmd) {
            $pgCtl = $cmd.Source
        }
        else {
            $candidates = @()
            foreach ($ver in @('16', '17', '15')) {
                if (-not [string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) {
                    $candidates += (Join-Path $env:LOCALAPPDATA "Programs\PostgreSQL\$ver\bin\pg_ctl.exe")
                }
                if (-not [string]::IsNullOrWhiteSpace($env:ProgramFiles)) {
                    $candidates += (Join-Path $env:ProgramFiles "PostgreSQL\$ver\bin\pg_ctl.exe")
                }
            }
            foreach ($candidate in $candidates) {
                if (Test-Path -LiteralPath $candidate -PathType Leaf) {
                    $pgCtl = $candidate
                    break
                }
            }
        }
    }

    if ([string]::IsNullOrWhiteSpace($pgCtl) -or -not (Test-Path -LiteralPath $pgCtl -PathType Leaf)) {
        throw "PostgreSQL 'pg_ctl.exe' could not be found. Add PostgreSQL 'bin' to PATH or set POSTGRES_HOME / POSTGRES_BIN_DIR."
    }

    $pgCtl = (Resolve-Path -LiteralPath $pgCtl).Path
    $pgBinDir = Split-Path -Parent $pgCtl
    $pgInstallRoot = Split-Path -Parent $pgBinDir

    $dataDir = $null
    if (-not [string]::IsNullOrWhiteSpace($env:PGDATA)) {
        $dataDir = $env:PGDATA
    }
    else {
        $dataCandidates = @(
            (Join-Path $repoRoot 'pgdata'),
            (Join-Path $backendDir 'pgdata'),
            (Join-Path $pgInstallRoot 'data')
        )
        foreach ($dc in $dataCandidates) {
            if (Test-Path -LiteralPath (Join-Path $dc 'PG_VERSION') -PathType Leaf) {
                $dataDir = $dc
                break
            }
        }
        if ([string]::IsNullOrWhiteSpace($dataDir)) {
            $dataDir = Join-Path $repoRoot 'pgdata'
        }
    }

    if (-not (Test-Path -LiteralPath $dataDir -PathType Container)) {
        throw "PostgreSQL data directory does not exist: '$dataDir'. Set PGDATA or initialize a cluster (e.g., '$repoRoot\pgdata')."
    }
    if (-not (Test-Path -LiteralPath (Join-Path $dataDir 'PG_VERSION') -PathType Leaf)) {
        throw "Invalid PostgreSQL data directory (missing PG_VERSION): '$dataDir'."
    }

    $logFile = if (-not [string]::IsNullOrWhiteSpace($env:PG_LOG_FILE)) {
        $env:PG_LOG_FILE
    }
    else {
        Join-Path $backendDir 'postgres.log'
    }

    $pgHost = if (-not [string]::IsNullOrWhiteSpace($env:PGHOST)) { $env:PGHOST.Trim() } else { '127.0.0.1' }
    $pgPort = if (-not [string]::IsNullOrWhiteSpace($env:PGPORT)) { $env:PGPORT.Trim() } else { '5432' }

    [int]$parsedPort = 0
    if (-not [int]::TryParse($pgPort, [ref]$parsedPort) -or $parsedPort -lt 1 -or $parsedPort -gt 65535) {
        throw "Invalid PGPORT value '$pgPort'. Expected an integer port between 1 and 65535."
    }

    return [PSCustomObject]@{
        PgCtl    = $pgCtl
        PgBinDir = $pgBinDir
        DataDir  = (Resolve-Path -LiteralPath $dataDir).Path
        LogFile  = $logFile
        Host     = $pgHost
        Port     = $parsedPort
    }
}
