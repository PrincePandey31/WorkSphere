param([string]$Root="$HOME\WorkSphere")
$ErrorActionPreference='Stop'
function Run($Exe, [string[]]$ArgsList){ & $Exe @ArgsList; if($LASTEXITCODE -ne 0){throw "$Exe failed ($LASTEXITCODE)"} }
. "$PSScriptRoot\test-env.ps1"
Push-Location $Root
try {
 Run docker @('compose','-p','worksphere-phase12','-f','compose.test.yml','up','-d','--wait')
 Set-Location apps/backend
 Run npx @('prisma','migrate','deploy')
 Run npx @('prisma','generate')
 Run npx @('prisma','db','seed')
 Run npm @('run','build')
 $tests=@('integrity','auth','workspace','projects','tasks','policy','realtime','queue','integrations-policy','phase12-security')
 foreach($t in $tests){if(!(Test-Path "tests/$t.test.ts")){throw "Missing test: $t"}}
 $coverageArgs=@('c8','--all','--include=src/**/*.ts','--exclude=src/generated/**','--reporter=text','--reporter=html','--reporter=lcov','tsx','--test','--test-concurrency=1') + @($tests | ForEach-Object {"tests/$_.test.ts"})
 Run npx $coverageArgs
 Set-Location "$Root/apps/frontend"
 Run npx @('tsc','--noEmit')
 Run npx @('vitest','run','--coverage')
 Run npm @('run','build')
 Set-Location "$Root/services/analytics"
 Run .\venv\Scripts\python.exe @('-m','pytest','-v','--cov=worksphere_analytics','--cov=app','--cov-report=term-missing','--cov-report=html')
} finally {Pop-Location}
