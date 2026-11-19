# P-V01 REV03: replays Edge/CDP somente em staging temporario.
$ErrorActionPreference='Stop'
$root=Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$source=Join-Path $root 'prototype'
$audit=Join-Path $source 'tests\evidence\P-V01_REV03'
$original='C:\Users\prove\source\repos\nivel-rdgv-P-V01-REV04\prototype\tests\pv01-rev02-expired-browser.cjs'
$expected='5BE846A70131C5957807820ABBD7D10AB6872411CC93B856D86FEE7938809B88'
if(!(Test-Path $original)){throw 'Script REV02 original nao encontrado'}
$sha=(Get-FileHash $original -Algorithm SHA256).Hash
if($sha -ne $expected){throw "Hash original REV02 nao confere: $sha"}
New-Item -ItemType Directory -Force $audit | Out-Null
$stage=Join-Path $env:TEMP ('rdgv-pv01-rev03-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force $stage | Out-Null
$summary=Join-Path $audit 'PV01_REV03_EDGE_HISTORICAL_REPLAY.log'
$failed=@()
try{
 Copy-Item -Path (Join-Path $source 'public') -Destination $stage -Recurse
 $tests=Join-Path $stage 'tests'
 New-Item -ItemType Directory -Force $tests | Out-Null
 Copy-Item -Path (Join-Path $source 'tests\*.cjs') -Destination $tests
 Copy-Item -Path $original -Destination $tests
 New-Item -ItemType Directory -Force (Join-Path $tests 'evidence\REV05') | Out-Null
 New-Item -ItemType Directory -Force (Join-Path $tests 'evidence\P-V01_REV02') | Out-Null
 Copy-Item -Path (Join-Path $source 'tests\evidence\REV05\cdp-puppeteer-compat.cjs') -Destination (Join-Path $tests 'evidence\REV05')
 $env:RDGV_PUPPETEER_MODULE=Join-Path $tests 'evidence\REV05\cdp-puppeteer-compat.cjs'
 $replay=@('browser-b02-hold.cjs','browser-smoke.cjs',
   'browser-gates-adversarial.cjs','browser-f01-rev04.cjs',
   'browser-f01-rev05.cjs','pv01-rev02-expired-browser.cjs')
 "P-V01 REV03 Edge/CDP; source=$root; original_sha=$sha; staging=$stage" | Set-Content -Encoding UTF8 $summary
 foreach($name in $replay){
  $log=Join-Path $audit ("REPLAY_"+$name+".log")
  $full=Join-Path $tests $name
  Push-Location $stage
  try{
   $result=& node $full 2>&1
   $code=$LASTEXITCODE
  }catch{
   $result=@("EXCEPTION: "+$_)
   $code=99
  }finally{Pop-Location}
  @($result | ForEach-Object { [string]$_ }) | Set-Content -Encoding UTF8 $log
  "$name EXIT=$code; log=$log" | Add-Content -Encoding UTF8 $summary
  if($code -ne 0){$failed+=("$name : $code")}
 }
 # Guardar artefatos novos do replay em pasta propria, sem sobrescrever os anteriores.
 $out=Join-Path $audit 'REPLAY_GENERATED'
 if(Test-Path $out){throw 'REPLAY_GENERATED ja existe, evitar sobrescrita'}
 New-Item -ItemType Directory -Force $out | Out-Null
 Get-ChildItem (Join-Path $tests 'evidence') -File -Recurse |
  Where-Object {$_.Name -ne 'cdp-puppeteer-compat.cjs'} |
  ForEach-Object {
   $rel=$_.FullName.Substring((Join-Path $tests 'evidence').Length).TrimStart('\')
   $target=Join-Path $out $rel
   New-Item -ItemType Directory -Force (Split-Path $target) | Out-Null
   Copy-Item $_.FullName $target
  }
 if($failed.Count -gt 0){throw ('Suite(s) falharam: '+($failed -join ', '))}
 'REPLAY_RESULT=PASS; zero scripts com exit!=0' | Add-Content -Encoding UTF8 $summary
 Write-Output 'P-V01 REV03 Edge/Cdp historical replay: PASS'
 Get-Content $summary | Select-Object -Last 8
}finally{
 if(Test-Path $stage){Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue}
 Remove-Item Env:\RDGV_PUPPETEER_MODULE -ErrorAction SilentlyContinue
}
