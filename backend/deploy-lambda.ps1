<#
.SYNOPSIS  Package a Lambda from this repo and deploy it, merging extra environment variables.
.EXAMPLE   .\backend\deploy-lambda.ps1 -Function downlowe-api -Entry movies\index.mjs -Env @{ LEGACY_AUTH = "on" }
Node functions get backend\shared\cognito-jwt.mjs copied next to the entry file.
#>
param(
  [Parameter(Mandatory)] [string] $Function,
  [Parameter(Mandatory)] [string] $Entry,           # path to index.mjs / controller.py
  [string[]] $Extra = @(),                          # extra files to put in the zip root
  [switch] $KeepExisting,                           # start from the deployed zip (bundled dependencies)
  [hashtable] $Env = @{},
  [string] $Region = "us-west-2"
)
$ErrorActionPreference = "Stop"
$root  = Split-Path $PSScriptRoot -Parent
$stage = Join-Path $env:TEMP "deploy-$Function"
Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory $stage | Out-Null
if ($KeepExisting) {
  $url = aws lambda get-function --function-name $Function --region $Region --query Code.Location --output text
  curl.exe -s -o "$stage.base.zip" $url
  Expand-Archive "$stage.base.zip" $stage -Force
}
Copy-Item (Join-Path $root $Entry) (Join-Path $stage (Split-Path $Entry -Leaf))
foreach ($f in $Extra) { Copy-Item (Join-Path $root $f) $stage }
$zip = "$stage.zip"
Remove-Item $zip -ErrorAction SilentlyContinue
Compress-Archive -Path "$stage\*" -DestinationPath $zip

# keep the previous code so a bad deploy can be rolled back
$old = aws lambda get-function --function-name $Function --region $Region --query Code.Location --output text
curl.exe -s -o (Join-Path $env:TEMP "$Function.previous.zip") $old

if ($Env.Count) {
  $cur = aws lambda get-function-configuration --function-name $Function --region $Region --query Environment.Variables --output json | ConvertFrom-Json
  $vars = @{}
  if ($cur) { $cur.PSObject.Properties | ForEach-Object { $vars[$_.Name] = $_.Value } }
  foreach ($k in $Env.Keys) { $vars[$k] = $Env[$k] }
  $file = Join-Path $env:TEMP "env-$Function.json"
  (@{ Variables = $vars } | ConvertTo-Json -Compress) | Set-Content $file -Encoding ASCII
  aws lambda update-function-configuration --function-name $Function --region $Region --environment "file://$file" --query LastUpdateStatus --output text
  Remove-Item $file -Force
  aws lambda wait function-updated --function-name $Function --region $Region
}
aws lambda update-function-code --function-name $Function --region $Region --zip-file "fileb://$zip" --query "[LastModified,CodeSize]" --output text
aws lambda wait function-updated --function-name $Function --region $Region
