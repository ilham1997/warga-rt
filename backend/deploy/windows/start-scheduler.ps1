param(
    [string]$Php = "php"
)

$ErrorActionPreference = "Stop"
$backend = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location -LiteralPath $backend
& $Php artisan schedule:work
