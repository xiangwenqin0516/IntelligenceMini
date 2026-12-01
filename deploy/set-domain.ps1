<#
    Switch the mini program to a fixed public domain (e.g. the Oray / natapp /
    Cloudflare Tunnel domain that fronts the NAS deployment).

    Usage:
        powershell -ExecutionPolicy Bypass -File .\deploy\set-domain.ps1 -Domain "your.domain.com"
        powershell -ExecutionPolicy Bypass -File .\deploy\set-domain.ps1 -Domain "your.domain.com" -Check

    What it does:
        1. Rewrites config/index.js API_BASE to https://<domain>/api
           (a .bak of the previous file is kept next to it)
        2. Prints the exact string to paste into the WeChat console
           (Development -> Development Settings -> Server Domains -> request)
        3. With -Check, verifies the domain really answers on /api/...

    IMPORTANT: this file is intentionally ASCII-only. Windows PowerShell 5.1
    reads a .ps1 as ANSI (GBK on zh-CN Windows) unless it has a BOM, and
    decoding UTF-8 CJK bytes that way can swallow the block-comment
    terminator and break the param block.
#>

param(
    [Parameter(Mandatory=$true)][string] $Domain,
    [string]$ApiPath = '/api',
    [switch]$Check
)

$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$projectRoot = Split-Path -Parent $scriptDir
$configFile = Join-Path $projectRoot 'config\index.js'

# strip an optional scheme and trailing slashes from the given domain
$publicHost = $Domain -replace '^https?://', '' -replace '/+$', ''
if ([string]::IsNullOrWhiteSpace($publicHost)) { throw "Domain is empty" }

$base = "https://$publicHost$ApiPath"

Write-Host "[set-domain] target API_BASE = $base" -ForegroundColor Cyan

if (-not (Test-Path $configFile)) { throw "config/index.js not found: $configFile" }
Copy-Item $configFile "$configFile.bak" -Force

# Read/write as UTF-8 explicitly: Get-Content -Raw would decode with the ANSI
# code page and corrupt the CJK comments in this file.
$utf8 = New-Object System.Text.UTF8Encoding($false)
$text = [System.IO.File]::ReadAllText($configFile, $utf8)
$new = [regex]::Replace($text, "API_BASE:\s*'[^']*'", "API_BASE: '$base'")
[System.IO.File]::WriteAllText($configFile, $new, $utf8)

Write-Host "[set-domain] config/index.js updated (backup: config\index.js.bak)" -ForegroundColor Green
Write-Host ""
Write-Host "  WeChat console : Development -> Development Settings -> Server Domains -> request"
Write-Host "                   add exactly (host only, no scheme / port / path):"
Write-Host "                   $publicHost" -ForegroundColor Yellow
Write-Host ""

if ($Check) {
    Write-Host "[set-domain] checking https://$publicHost$ApiPath/auth/me ..." -ForegroundColor Cyan
    try {
        $r = Invoke-WebRequest -Uri "https://$publicHost$ApiPath/auth/me" -UseBasicParsing -TimeoutSec 20 -ErrorAction Stop
        Write-Host "  HTTP $($r.StatusCode)" -ForegroundColor Green
    } catch {
        $resp = $_.Exception.Response
        if ($resp) {
            $code = [int]$resp.StatusCode
            if ($code -eq 401) {
                Write-Host "  HTTP 401 - domain is alive and forwarding to the backend (401 = auth required, expected)" -ForegroundColor Green
            } else {
                Write-Host "  HTTP $code - domain answered but not with the expected backend response" -ForegroundColor Yellow
            }
        } else {
            Write-Host "  FAILED: $($_.Exception.Message)" -ForegroundColor Red
        }
    }
}

Write-Host "Next: re-run the preview so the device gets the new bundle." -ForegroundColor DarkGray
