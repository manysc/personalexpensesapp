<#
.SYNOPSIS
    Start or stop the whole app: Postgres and SeaweedFS (Docker), the backend and the frontend.

.DESCRIPTION
    start  Starts Docker Desktop if needed, then Postgres and SeaweedFS, then the backend
           (http://localhost:8000) and the frontend (http://localhost:3000) in the background.
           Whatever is already running is left alone.
    stop   Stops the frontend and the backend, backs up Postgres and SeaweedFS, then stops this
           project's containers. If a backup fails the containers keep running, so it can be retried.
           Docker Desktop itself stays open.

    Ctrl+C is ignored while it runs: VS Code sends one to open terminals when the Python extension
    activates the .venv, which used to end the script halfway. Close the terminal to abort.

    Output goes to logs/backend.log and logs/frontend.log, the same files the MCP restart_app tool uses.

.EXAMPLE
    .\scripts\app.ps1 start

.EXAMPLE
    .\scripts\app.ps1 stop -NoBackup
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory, Position = 0)]
    [ValidateSet('start', 'stop')]
    [string]$Action,

    # stop: don't back up first.
    [switch]$NoBackup
)

$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
$LogDir = Join-Path $Repo 'logs'
$ComposeFile = Join-Path $Repo 'docker-compose.yml'

$Apps = @{
    backend  = @{ Port = 8000; Url = 'http://localhost:8000'; Log = Join-Path $LogDir 'backend.log' }
    frontend = @{ Port = 3000; Url = 'http://localhost:3000'; Log = Join-Path $LogDir 'frontend.log' }
}

function Set-IgnoreCtrlC([bool]$Ignore) {
    # The process-wide flag, which docker, uv and npm inherit. [Console]::TreatControlCAsInput is not
    # enough: running a native command resets it.
    if (-not ('ExpensesApp.Console' -as [type])) {
        Add-Type -Namespace ExpensesApp -Name Console -MemberDefinition `
            '[DllImport("kernel32.dll")] public static extern bool SetConsoleCtrlHandler(IntPtr handler, bool add);'
    }
    [void][ExpensesApp.Console]::SetConsoleCtrlHandler([IntPtr]::Zero, $Ignore)
}

function Get-AppProcess([string]$App) {
    # Matched by command line, not by port, so another project's server on the same port is never touched.
    if ($App -eq 'backend') {
        $names = 'uv.exe', 'uvicorn.exe', 'python.exe'
        $pattern = 'personal_expenses_app\.(serve|api\.app)\b'
    }
    else {
        $names = , 'node.exe'
        $pattern = [regex]::Escape((Join-Path $Repo 'frontend\node_modules')) + '\\.*next\\dist\\bin\\next"?\s+(dev|start)\b'
    }
    Get-CimInstance Win32_Process |
        Where-Object { $names -contains $_.Name -and $_.CommandLine -match $pattern }
}

function Test-Port([int]$Port) {
    [bool](Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)
}

function Test-Docker {
    $ErrorActionPreference = 'Continue'  # Windows PowerShell turns redirected stderr into errors
    docker version *> $null
    $LASTEXITCODE -eq 0
}

function Start-Docker {
    if (Test-Docker) { return }
    Write-Host 'Starting Docker Desktop (this can take a minute)...'
    Start-Process (Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe')
    $deadline = (Get-Date).AddMinutes(3)
    while (-not (Test-Docker)) {
        if ((Get-Date) -gt $deadline) { throw 'Docker Desktop did not become ready within 3 minutes.' }
        Start-Sleep -Seconds 2
    }
}

function Assert-Config {
    foreach ($file in '.env', 's3.json', 'seaweedfs\identities.json') {
        $path = Join-Path $Repo $file
        if (Test-Path $path -PathType Leaf) { continue }
        if (Test-Path $path -PathType Container) {
            throw "$file is a folder (Docker creates one when the file is missing). Delete it and create the file from its .example; see 'Configure' in README.md."
        }
        throw "$file is missing. Create it from its .example; see 'Configure' in README.md."
    }
}

function Start-Server([string]$App, [string]$Directory, [string]$Command) {
    # Returns $true if it launched the server, $false if it was already running.
    $spec = $Apps[$App]
    if (Get-AppProcess $App) {
        Write-Host "The $App is already running."
        return $false
    }
    if (Test-Port $spec.Port) { throw "Port $($spec.Port) is in use by another program; cannot start the $App." }
    Write-Host "Starting the $App..."
    New-Item -ItemType Directory -Force $LogDir | Out-Null
    # cmd keeps stdout and stderr in one log; the hidden window outlives this terminal.
    Start-Process cmd.exe -WindowStyle Hidden -WorkingDirectory $Directory `
        -ArgumentList "/d /s /c `"$Command > `"$($spec.Log)`" 2>&1`""
    return $true
}

function Wait-Server([string]$App) {
    $spec = $Apps[$App]
    $deadline = (Get-Date).AddSeconds(90)
    while ((Get-Date) -lt $deadline) {
        if ($App -eq 'backend') {
            # The reloader opens the port before the app has started, so ask the app itself.
            try {
                Invoke-WebRequest 'http://127.0.0.1:8000/openapi.json' -UseBasicParsing -TimeoutSec 3 | Out-Null
                return
            }
            catch { }
        }
        elseif (Test-Port $spec.Port) { return }
        Start-Sleep -Seconds 1
    }
    if (Test-Path $spec.Log) { Get-Content $spec.Log -Tail 30 | Out-Host }
    throw "The $App did not start within 90 seconds. Its log is $($spec.Log)"
}

function Stop-Server([string]$App) {
    $processes = @(Get-AppProcess $App)
    if (-not $processes) {
        Write-Host "The $App is not running."
        return
    }
    Write-Host "Stopping the $App..."
    & {
        $ErrorActionPreference = 'Continue'  # a child may already be gone when its turn comes
        foreach ($process in $processes) { taskkill.exe /PID $process.ProcessId /T /F *> $null }
    }
    $deadline = (Get-Date).AddSeconds(15)
    while (Get-AppProcess $App) {
        if ((Get-Date) -gt $deadline) { throw "The $App is still running." }
        Start-Sleep -Milliseconds 500
    }
}

function Start-App {
    Assert-Config
    Start-Docker
    Write-Host 'Starting Postgres and SeaweedFS...'
    docker compose -f $ComposeFile up -d --wait postgres seaweedfs
    if ($LASTEXITCODE -ne 0) {
        throw 'Postgres or SeaweedFS did not start (see above). If a port is already allocated, stop the second-brain containers: they use the same ones.'
    }

    $frontendDir = Join-Path $Repo 'frontend'
    if (-not (Test-Path (Join-Path $frontendDir 'node_modules'))) {
        Write-Host 'Installing the frontend packages...'
        npm.cmd --prefix $frontendDir install
        if ($LASTEXITCODE -ne 0) { throw 'npm install failed.' }
    }

    # s3.json names the in-network "seaweedfs" host; from here it is localhost:8333.
    $s3Url = if ($env:S3_ENDPOINT_URL) { $env:S3_ENDPOINT_URL } else { 'http://localhost:8333' }
    $backend = "set `"S3_ENDPOINT_URL=$s3Url`"&& set PYTHONUNBUFFERED=1&& set PYTHONIOENCODING=utf-8&& uv run python -m personal_expenses_app.serve"
    # Launch both, then wait for both.
    $launched = @(
        if (Start-Server backend $Repo $backend) { 'backend' }
        if (Start-Server frontend $frontendDir 'npm.cmd run dev -- --port 3000') { 'frontend' }
    )
    foreach ($app in $launched) { Wait-Server $app }

    Write-Host ''
    Write-Host "App:  $($Apps.frontend.Url)" -ForegroundColor Green
    Write-Host "API:  $($Apps.backend.Url)/docs"
    Write-Host "Logs: $LogDir"
}

function Stop-App {
    Stop-Server frontend
    Stop-Server backend

    if (-not (Test-Docker)) {
        Write-Host 'Docker is not running, so there are no containers to back up or stop.'
        return
    }
    $running = @(docker compose -f $ComposeFile ps --status running --services)
    if ($LASTEXITCODE -ne 0) { throw 'Could not list the containers (see above).' }
    if (-not $running) {
        Write-Host 'The containers are not running.'
        return
    }
    if (-not $NoBackup) {
        uv run --project $Repo python -m personal_expenses_app.infrastructure.app_backup
        if ($LASTEXITCODE -ne 0) {
            throw 'A backup failed, so the containers were left running. Run stop again to retry, or add -NoBackup to skip the backup.'
        }
    }
    Write-Host 'Stopping the containers...'
    docker compose -f $ComposeFile stop
    if ($LASTEXITCODE -ne 0) { throw 'Some containers did not stop (see above).' }
    Write-Host 'Stopped.' -ForegroundColor Green
}

Set-IgnoreCtrlC $true
try {
    if ($Action -eq 'start') { Start-App } else { Stop-App }
}
catch {
    Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
finally {
    Set-IgnoreCtrlC $false
}
