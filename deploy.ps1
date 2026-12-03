# Push your changes to GitHub and update the server in one command (Windows PowerShell):
#   .\deploy.ps1 "what changed"
# First time only, save the server address:   "root@YOUR_SERVER_IP" | Set-Content .deploy-host
param([string]$Message = "update")
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

git add -A
git diff --cached --quiet
if ($LASTEXITCODE -ne 0) { git commit -m $Message; if ($LASTEXITCODE -ne 0) { throw "git commit failed" } }
git push
if ($LASTEXITCODE -ne 0) { throw "git push failed" }

if (-not (Test-Path .deploy-host)) { throw "Create .deploy-host containing e.g. root@1.2.3.4" }
$server = (Get-Content .deploy-host -TotalCount 1).Trim()
ssh -t $server "sudo bash /opt/sales-crm/deploy/update.sh"
if ($LASTEXITCODE -ne 0) { throw "Server update failed" }
