$ErrorActionPreference='Stop'
$path=Join-Path $PSScriptRoot '.env'
if(Test-Path $path){throw 'deploy/.env already exists; refusing to overwrite'}
function Secret { $b=New-Object byte[] 32; $r=[Security.Cryptography.RandomNumberGenerator]::Create(); try{$r.GetBytes($b)}finally{$r.Dispose()}; return ([BitConverter]::ToString($b)).Replace('-','').ToLowerInvariant() }
$db=Secret; $jwt=Secret; $svc=Secret
(Get-Content (Join-Path $PSScriptRoot '.env.example') -Raw).Replace('REPLACE_WITH_SAME_PASSWORD',$db).Replace('REPLACE_WITH_64_HEX_CHARACTERS',$jwt).Replace('POSTGRES_PASSWORD=REPLACE_WITH_RANDOM_HEX',"POSTGRES_PASSWORD=$db").Replace('ANALYTICS_SERVICE_TOKEN=REPLACE_WITH_RANDOM_HEX',"ANALYTICS_SERVICE_TOKEN=$svc") | Set-Content $path -Encoding ascii
Write-Host 'Created deploy/.env (do not commit).'
