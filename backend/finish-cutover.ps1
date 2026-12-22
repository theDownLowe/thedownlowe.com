<#
.SYNOPSIS  Final step of the move to Cognito: switch off every old login path.
Run this only after you have signed in with your new account and confirmed Movie Lounge,
Jaxon's Treasures and a server tile all work. After it runs:
  * Movie Lounge usernames/passwords and the shared Jaxon's password stop working
  * the shared admin keys stop working
  * plaintext passwords are removed from the DynamoDB "users" table
  * the Perforce controller's open Function URL is deleted (it is only reachable through the API now)
#>
param([string] $Region = "us-west-2")
$ErrorActionPreference = "Stop"

function Set-Env($fn, [hashtable] $set, [string[]] $remove = @()) {
  $cur = aws lambda get-function-configuration --function-name $fn --region $Region --query Environment.Variables --output json | ConvertFrom-Json
  $vars = @{}
  if ($cur) { $cur.PSObject.Properties | ForEach-Object { $vars[$_.Name] = $_.Value } }
  foreach ($k in $remove) { $vars.Remove($k) }
  foreach ($k in $set.Keys) { $vars[$k] = $set[$k] }
  $file = Join-Path $env:TEMP "env-$fn.json"
  (@{ Variables = $vars } | ConvertTo-Json -Compress) | Set-Content $file -Encoding ASCII
  aws lambda update-function-configuration --function-name $fn --region $Region --environment "file://$file" --query LastUpdateStatus --output text
  Remove-Item $file -Force
  aws lambda wait function-updated --function-name $fn --region $Region
}

Set-Env downlowe-api @{ LEGACY_AUTH = "off" } -remove @("AUTH_SECRET")
Set-Env jaxons-treasures-api @{ LEGACY_AUTH = "off" } -remove @("AUTH_SECRET", "OWNER_PASSWORD")
Set-Env p4-thedownlowe-Controller-c3vYl7s422Ez @{ LEGACY_KEYS = "off" } -remove @("ADMIN_KEY")
Set-Env gtnh-minecraft-Controller-eP7IZJNazZ7B @{ LEGACY_KEYS = "off" } -remove @("ADMIN_KEY")

# plaintext passwords in the old Movie Lounge user table
$users = aws dynamodb scan --table-name users --region $Region --query "Items[].username.S" --output json | ConvertFrom-Json
foreach ($u in $users) {
  $kf = Join-Path $env:TEMP "key-$u.json"
  (@{ username = @{ S = $u } } | ConvertTo-Json -Compress) | Set-Content $kf -Encoding ASCII
  aws dynamodb update-item --table-name users --region $Region --key "file://$kf" --update-expression "REMOVE password" | Out-Null
  Remove-Item $kf -Force
}
"removed stored passwords for $($users.Count) users"

# the Perforce page now goes through API Gateway; the open URL is no longer needed
aws lambda delete-function-url-config --function-name p4-thedownlowe-Controller-c3vYl7s422Ez --region $Region
"done"
