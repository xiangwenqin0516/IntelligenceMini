<#
    Tunnel helper for mini program development.

    Starts a public HTTPS tunnel that points to the backend and then rewrites
    config/index.js API_BASE with the generated https URL.

    The backend now runs on the NAS (192.168.31.215). Its nginx listens on 8443
    and serves both the SPA and /api/, so the default target is that address.
    Pass -LocalUrl to point somewhere else (for example a local Spring Boot
    instance on http://localhost:8080).

    Usage:
        powershell -ExecutionPolicy Bypass -File .\deploy\tunnel.ps1
        powershell -ExecutionPolicy Bypass -File .\deploy\tunnel.ps1 -Mode serveo
        powershell -ExecutionPolicy Bypass -File .\deploy\tunnel.ps1 -Mode cloudflared
        powershell -ExecutionPolicy Bypass -File .\deploy\tunnel.ps1 -LocalUrl http://localhost:8080

    Modes:
        cloudflared  needs cloudflared.exe (next to this script, or on PATH)
                     URL looks like https://xxx.trycloudflare.com
        serveo       no install needed, uses the system ssh client
                     URL looks like https://xxx.serveousercontent.com

    Notes:
        - The URL changes on every restart. Two places must be updated:
             1) config/index.js API_BASE (this script rewrites it automatically)
             2) the request legal domain in the WeChat console (the script prints it)
        - This script is intentionally ASCII-only: Windows PowerShell 5.1 reads
          .ps1 as ANSI(GBK) unless there is a BOM, which mangles CJK strings.
#>

param(
    [string]$LocalUrl = 'http://192.168.31.215:8443',
    [ValidateSet('auto', 'cloudflared', 'serveo')]
    [string]$Mode = 'auto',
    [switch]$NoWrite
)

$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$projectRoot = Split-Path -Parent $scriptDir
$configFile = Join-Path $projectRoot 'config\index.js'

function Write-Info($msg) { Write-Host "[tunnel] $msg" -ForegroundColor Cyan }
function Write-Warn($msg) { Write-Host "[tunnel] $msg" -ForegroundColor Yellow }
function Write-Err($msg) { Write-Host "[tunnel] $msg" -ForegroundColor Red }

# --- resolve the tunnel mode ---------------------------------------------
$cfCmd = Get-Command cloudflared -ErrorAction SilentlyContinue
$cfLocal = Join-Path $scriptDir 'cloudflared.exe'
if (Test-Path $cfLocal) { $cfPath = $cfLocal }
elseif ($cfCmd) { $cfPath = $cfCmd.Source }
else { $cfPath = $null }

$sshPath = $null
$sshCmd = Get-Command ssh -ErrorAction SilentlyContinue
if ($sshCmd) { $sshPath = $sshCmd.Source }
elseif (Test-Path 'C:\windows\System32\OpenSSH\ssh.exe') { $sshPath = 'C:\windows\System32\OpenSSH\ssh.exe' }

if ($Mode -eq 'auto') {
    if ($cfPath) { $Mode = 'cloudflared' }
    elseif ($sshPath) { $Mode = 'serveo' }
    else { Write-Err "Neither cloudflared nor ssh is available."; exit 1 }
}
Write-Info "mode = $Mode"

# --- check the backend is alive ------------------------------------------
try {
    $r = Invoke-WebRequest -Uri "$LocalUrl/api/auth/me" -UseBasicParsing -TimeoutSec 5 -ErrorAction Stop
    Write-Warn "backend answered with HTTP $($r.StatusCode) - looks alive."
} catch {
    $resp = $_.Exception.Response
    if ($resp) {
        Write-Info "backend answered HTTP $([int]$resp.StatusCode) - looks alive."
    } else {
        Write-Warn "cannot reach $LocalUrl - check that the NAS backend is up (or start it locally):"
        Write-Host "        py -3 D:\Code\GitCode\Intelligence\deploy\nas-deploy.py"
    }
}

# --- start the tunnel ----------------------------------------------------
$logFile = Join-Path $scriptDir 'tunnel.log'
$errFile = Join-Path $scriptDir 'tunnel.err.log'
$urlPattern = 'https://[a-zA-Z0-9\-]+\.(trycloudflare\.com|serveousercontent\.com)'
$url = $null
$proc = $null

if ($Mode -eq 'cloudflared') {
    if (-not $cfPath) {
        Write-Err "cloudflared.exe not found."
        Write-Host "  1) Download: https://github.com/cloudflare/cloudflared/releases"
        Write-Host "  2) Put cloudflared.exe next to this script, or use -Mode serveo."
        exit 1
    }
    Write-Info "starting cloudflared quick tunnel to $LocalUrl ..."
    $proc = Start-Process -FilePath $cfPath `
        -ArgumentList @('tunnel', '--url', $LocalUrl, '--no-autoupdate') `
        -RedirectStandardOutput $logFile `
        -RedirectStandardError $errFile `
        -PassThru -WindowStyle Hidden
} else {
    if (-not $sshPath) {
        Write-Err "ssh client not found (OpenSSH). Use -Mode cloudflared instead."
        exit 1
    }
    Write-Info "starting serveo tunnel via ssh to $LocalUrl ..."
    # serveo -R target must be host:port, no scheme prefix
    $forwardTarget = $LocalUrl -replace '^https?://', ''
    $proc = Start-Process -FilePath $sshPath `
        -ArgumentList @('-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=NUL',
                        '-o', 'ServerAliveInterval=30', '-R', "80:$forwardTarget", 'serveo.net') `
        -RedirectStandardOutput $logFile `
        -RedirectStandardError $errFile `
        -PassThru -WindowStyle Hidden
}

# --- wait for the public URL ---------------------------------------------
for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Seconds 1
    foreach ($f in @($logFile, $errFile)) {
        if (-not (Test-Path $f)) { continue }
        $content = Get-Content $f -Raw -ErrorAction SilentlyContinue
        if (-not $content) { continue }
        $m = [regex]::Match($content, $urlPattern)
        if ($m.Success) { $url = $m.Value; break }
    }
    if ($url) { break }
    if ($proc.HasExited) {
        Write-Err "tunnel exited early."
        Get-Content $logFile -Tail 20 -ErrorAction SilentlyContinue
        Get-Content $errFile -Tail 20 -ErrorAction SilentlyContinue
        exit 1
    }
}

if (-not $url) {
    Write-Err "timeout waiting for the tunnel URL."
    exit 1
}

$hostName = $url -replace '^https://', ''
Write-Host ""
Write-Host "  Public base URL : $url/api" -ForegroundColor Green
Write-Host "  WeChat console  : Development -> Development Settings -> Server Domains -> request"
Write-Host "                     add only the host (no scheme / port / path):"
Write-Host "                     $hostName" -ForegroundColor Yellow
Write-Host ""

if (-not $NoWrite) {
    if (-not (Test-Path $configFile)) { Write-Err "config file not found: $configFile"; exit 1 }
    Copy-Item $configFile "$configFile.bak" -Force

    # IMPORTANT: read/write as UTF-8 explicitly.
    # Get-Content -Raw decodes with the ANSI code page (GBK on zh-CN Windows),
    # which corrupts UTF-8 CJK comments and can swallow newlines.
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    $text = [System.IO.File]::ReadAllText($configFile, $utf8)
    $new = [regex]::Replace($text, "API_BASE:\s*'[^']*'", "API_BASE: '$url/api'")
    [System.IO.File]::WriteAllText($configFile, $new, $utf8)

    Write-Info "config/index.js updated (backup: config\index.js.bak)"
    Write-Info "now open the project in WeChat DevTools and start debugging."
}

Write-Host "Press Ctrl+C to stop the tunnel." -ForegroundColor DarkGray
try { Wait-Process -Id $proc.Id } catch { Write-Info "tunnel stopped." }
