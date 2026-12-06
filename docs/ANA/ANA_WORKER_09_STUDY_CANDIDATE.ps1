# Parameterized single-request homologation worker. No production scheduling.
param([Parameter(Mandatory=$true)][string]$JobFile,[switch]$ValidateOnly,[switch]$RecoveryProbe,[ValidateSet(20,30,40,60)][int]$Arm=40,[string]$StudyId="ROUND01")
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$Root='G:\Meu Drive\GPT\NIVEL RDGV'
$d=Join-Path $Root 'docs\ANA'
$o=Join-Path $Root 'originais\BANCO_MESTRE_ANA\lotes\ANA-09'
$lock=[IO.File]::Open((Join-Path $env:LOCALAPPDATA 'NRDGV_ANA09_EXCLUSIVE.lock'),[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
$work=$null
try {
 $work=Join-Path $env:LOCALAPPDATA ('NRDGV_ANA09_FOCAL_'+[guid]::NewGuid().ToString('N'))
 New-Item -ItemType Directory -Path $work|Out-Null
 $utf8=New-Object Text.UTF8Encoding($false)
 Push-Location $d
 try {
 $validator=if($RecoveryProbe){'ANA_VALIDATE_CONTROL_09_CANDIDATE.py'}else{'ANA_ADAPTER_09_REV08.py'}
 $jobJson=& python -B (Join-Path $d $validator) $JobFile
 if($LASTEXITCODE -ne 0){throw 'ADAPTER_VALIDATION_FAILED'}
 } finally {Pop-Location}
 $job=$jobJson|ConvertFrom-Json
 if($job.station -ne '56850000'){throw 'GV_ONLY'}
 if($StudyId -notmatch '^[A-Za-z0-9_-]{1,40}$'){throw 'INVALID_STUDY_ID'}
 $existing=Test-Path (Join-Path (Join-Path $o 'manifests') $job.job_id)
 if($RecoveryProbe -and -not $existing){throw 'CONTROL_REQUIRES_EXISTING_MANIFEST'}
 if(-not $RecoveryProbe -and $existing){throw 'ALREADY_RECORDED_RECONCILE'}
 if($ValidateOnly){[pscustomobject]@{result='PASS_VALIDATE_ONLY';job_id=$job.job_id;station=$job.station;product=$job.product}|ConvertTo-Json -Compress; return}
function Classify([int]$s) {
 switch ($s) {
  200 {'HTTP_OK'} 401 {'AUTHENTICATION'} 403 {'AUTHORIZATION'}
  429 {'RATE_LIMIT'} 408 {'TIMEOUT'} 417 {'UNEXPECTED_SERVER_RESPONSE'}
  default { if($s -ge 500){'UNAVAILABLE'}elseif($s -ge 400){'VALIDATION'}elseif($s -ge 300){'REDIRECT_REFUSED'}else{'UNEXPECTED_STATUS'} }
 }
}
Add-Type -AssemblyName System.Security
Add-Type -AssemblyName System.Net.Http
. (Join-Path $d 'ANA_TOKEN_09_CANDIDATE.ps1')
$paceState=Join-Path $env:LOCALAPPDATA ('NRDGV_ANA09_REV06\study_'+$StudyId+'_'+$Arm+'.json')
$tokenPath=Join-Path $env:LOCALAPPDATA 'NRDGV_ANA09_REV06\token_candidate.dpapi'
function Start-AnaPaced([string]$Kind){
 $opts=@('before','--state',$paceState,'--arm',[string]$Arm,'--kind',$Kind,'--job',$job.job_id)
 if($Kind -ne 'AUTH' -and $null -ne $script:tokenAge){$opts+=@('--token-age',([double]$script:tokenAge).ToString('R',[Globalization.CultureInfo]::InvariantCulture))}
 & python -B (Join-Path $d 'ANA_STUDY_09_CANDIDATE.py') @opts | Out-Null
 if($LASTEXITCODE -ne 0){throw 'PACE_BEGIN_FAILED'}
}
function Complete-AnaPaced([string]$Kind,[int]$Status,[double]$Latency,[string]$Retry,[bool]$Valid=$false,[int]$Bytes=0){
 $args2=@('after','--state',$paceState,'--arm',[string]$Arm,'--kind',$Kind,'--status',[string]$Status,'--latency',$Latency.ToString('R',[Globalization.CultureInfo]::InvariantCulture),'--bytes',[string]$Bytes)
 if($Valid){$args2+='--valid'}
 if($Retry){$args2+=@('--retry-after',$Retry)}
 & python -B (Join-Path $d 'ANA_STUDY_09_CANDIDATE.py') @args2 | Out-Null
 if($LASTEXITCODE -ne 0){throw 'PACE_FINISH_FAILED'}
}
$catalog=Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $Root 'originais\BANCO_MESTRE_ANA\catalogo\openapi\OPENAPI_V1_v1.0.3984.2.json') | ConvertFrom-Json
$base='https://www.ana.gov.br/hidrowebservice'
$authPath='/EstacoesTelemetricas/OAUth/v1'
$invPath='/EstacoesTelemetricas/HidroInventarioEstacoes/v1'
$paramName=$catalog.paths.$invPath.get.parameters[0].name
$invUrl=$base+$invPath+'?'+[uri]::EscapeDataString($paramName)+'=56850000'
$ev=[ordered]@{activity='ANA-02';at=(Get-Date).ToString('o');method='GET';version='V1 v1.0.3984.2';auth_url=$base+$authPath;inventory_url=$invUrl;station='56850000';auth_status=$null;token_received=$false;inventory_status=$null;count=0;station_match=$false;fields=@();result='NO_GO';classification='NOT_RUN'}
$handler=New-Object Net.Http.HttpClientHandler
$handler.AllowAutoRedirect=$false
$http=New-Object Net.Http.HttpClient($handler)
$http.Timeout=[TimeSpan]::FromSeconds(60)
function Request([string]$url,[hashtable]$headers){
 $req=New-Object Net.Http.HttpRequestMessage([Net.Http.HttpMethod]::Get,$url)
 try {
  foreach($key in $headers.Keys){if(-not $req.Headers.TryAddWithoutValidation($key,[string]$headers[$key])){throw 'HEADER_REJECTED'}}
  Start-AnaPaced 'AUTH'
  $watch=[Diagnostics.Stopwatch]::StartNew();$status=0;$retry=$null;$res=$null;$authValid=$false
  try {
   $res=$http.SendAsync($req).GetAwaiter().GetResult()
   $status=[int]$res.StatusCode
   if($res.Headers.RetryAfter){$retry=$res.Headers.RetryAfter.ToString()}
   $body=$null
   if($status -eq 200){try{$body=$res.Content.ReadAsStringAsync().GetAwaiter().GetResult() | ConvertFrom-Json}catch{$status=0;throw}}
   if($status -eq 200 -and $body){try{$ii=$body.items;if($ii -is [string]){$ii=$ii|ConvertFrom-Json};$tt=@($ii|ForEach-Object {if($_.tokenautenticacao){[string]$_.tokenautenticacao}});$authValid=($tt.Count -eq 1 -and $tt[0] -match '^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$')}catch{$authValid=$false}}
   [pscustomobject]@{status=$status;body=$body;retry=$retry}
  }finally{
   $watch.Stop();if($res){$res.Dispose()}
   Complete-AnaPaced 'AUTH' $status $watch.Elapsed.TotalSeconds $retry $authValid
  }
 }finally{$req.Dispose()}
}
function FindValue($obj,[string[]]$names){
 foreach($name in $names){$p=$obj.PSObject.Properties[$name];if($p -and $p.Value -is [string] -and $p.Value){return $p.Value}}
 return $null
}
 $quota=(& node (Join-Path $d 'ANA_QUOTA_09_REV01.cjs')|ConvertFrom-Json)
 if($LASTEXITCODE -ne 0 -or $quota.available_conservative_bytes -lt 10000000000){throw 'QUOTA_NOT_VERIFIED'}
 $ev.classification='TOKEN_CACHE'
 $token=Get-AnaCachedToken $tokenPath
 if(-not $token){
 $ev.classification='CREDENTIAL_FORMAT_OR_CONTEXT'
 $protected=[IO.File]::ReadAllBytes((Join-Path $Root 'privado\ana.dpapi'))
 $clear=[Security.Cryptography.ProtectedData]::Unprotect($protected,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
 try {
  $cred=[Text.Encoding]::UTF8.GetString($clear) | ConvertFrom-Json
  $user=FindValue $cred @('Identificador','identificador','username','user','usuario','login','email')
  $password=FindValue $cred @('Senha','senha','password','pass')
 }finally{[Array]::Clear($clear,0,$clear.Length);Remove-Variable clear,cred -ErrorAction SilentlyContinue}
 if(-not $user -or -not $password){throw 'CREDENTIAL_SCHEMA_UNRECOGNIZED'}
 $ev.classification='AUTH_REQUEST_FAILED'
 $a=Request ($base+$authPath) @{Identificador=$user;Senha=$password}
 Remove-Variable user,password -ErrorAction SilentlyContinue
 $ev.auth_status=$a.status
 $ev.classification=Classify $a.status
 if($a.retry){$ev.auth_retry_after=$a.retry}
 if($a.status -ne 200){throw 'AUTH_HTTP_REJECTED'}
 $ev.classification='AUTH_RESPONSE_NO_TOKEN'
 if($null -eq $a.body){throw 'AUTH_RESPONSE_NOT_JSON'}
 $items=$a.body.items
 if($items -is [string]){$items=$items|ConvertFrom-Json}
 $tokens=@($items|ForEach-Object {if($_.tokenautenticacao){[string]$_.tokenautenticacao}})
 if($tokens.Count -ne 1){throw 'TOKEN_FIELD_UNVERIFIED'}
 $token=$tokens[0]
 Set-AnaCachedToken $tokenPath $token
 Remove-Variable a,items,tokens -ErrorAction SilentlyContinue
 }
 $script:tokenAge=Get-AnaCachedTokenAge $tokenPath
 $ev.token_received=$true
 $q=$job.parameters.PSObject.Properties
 $url=$base+$job.route+'?'+(($q|ForEach-Object {[uri]::EscapeDataString($_.Name)+'='+[uri]::EscapeDataString([string]$_.Value)}) -join '&')
 $req=New-Object Net.Http.HttpRequestMessage([Net.Http.HttpMethod]::Get,$url)
 $res=$null
 try {
 if(-not $req.Headers.TryAddWithoutValidation('Authorization',('Bearer '+$token))){throw 'HEADER_REJECTED'}
 $ev.classification='DATA_REQUEST'
 $kind=if($RecoveryProbe){'PROBE:'+$job.route}else{'DATA:'+$job.route}
 Start-AnaPaced $kind
 $watch=[Diagnostics.Stopwatch]::StartNew();$code=0;$retry=$null;$valid=$false;$size=0
 try{
  $res=$http.SendAsync($req).GetAwaiter().GetResult()
  if($res.Headers.RetryAfter){$retry=$res.Headers.RetryAfter.ToString()}
  $bytes=$res.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult()
  $code=[int]$res.StatusCode
  $watch.Stop()
  $size=$bytes.Length
  if($code -eq 200){
   try{
    $b=[Text.Encoding]::UTF8.GetString($bytes)|ConvertFrom-Json
    $valid=($null -ne $b.items -and $b.items -is [array] -and ($null -eq $b.status -or [string]$b.status -match '^200|^OK$'))
    if($valid){foreach($item in $b.items){if([string]$item.codigoestacao -ne [string]$job.station){$valid=$false;break}}}
    if($RecoveryProbe -and @($b.items).Count -eq 0){$valid=$false}
   }catch{$valid=$false}
  }
 }finally{
  $watch.Stop()
  if($res -and [int]$res.StatusCode -eq 401){Clear-AnaCachedToken $tokenPath}
  Complete-AnaPaced $kind $code $watch.Elapsed.TotalSeconds $retry $valid $size
 }
 if([Text.Encoding]::UTF8.GetString($bytes).Contains($token)){throw 'SECRET_GUARD'}
 if($RecoveryProbe){@{result='CONTROL_PROBE';http=$code;valid=$valid;bytes=$size}|ConvertTo-Json -Compress;return}
 $quota=(& node (Join-Path $d 'ANA_QUOTA_09_REV01.cjs')|ConvertFrom-Json)
 if($LASTEXITCODE -ne 0 -or $quota.available_conservative_bytes -lt 10000000000){throw 'QUOTA_NOT_VERIFIED_BEFORE_COMMIT'}
 $meta=[ordered]@{}
 foreach($p in $job.PSObject.Properties){$meta[$p.Name]=$p.Value}
 $meta.activity='ANA-09';$meta.kind='PARAMETERIZED_HOMOLOGATION_RHYTHM_CANDIDATE';$meta.captured_at=(Get-Date).ToString('o');$meta.http=$code;$meta.attempt=[int]((Get-Content -Raw -Encoding UTF8 -LiteralPath $JobFile | ConvertFrom-Json).attempt);$meta.quota=$quota;$meta.coverage='NOT_VERIFIED'
 $meta.study_id=$StudyId;$meta.study_arm_seconds=$Arm;$meta.ana_response_ms=[math]::Round($watch.Elapsed.TotalMilliseconds);$meta.retry_after=if($res.Headers.RetryAfter){$res.Headers.RetryAfter.ToString()}else{$null}
 $rawfile=Join-Path $work 'raw.bin';$metafile=Join-Path $work 'meta.json'
 [IO.File]::WriteAllBytes($rawfile,$bytes);[IO.File]::WriteAllText($metafile,($meta|ConvertTo-Json -Depth 15 -Compress),$utf8)
 $result=& python -B (Join-Path $d 'ANA_PERSIST_09_REV08.py') $metafile $rawfile
 if($LASTEXITCODE -ne 0){throw 'PERSIST_FAILED'}
 $m=$result|ConvertFrom-Json
 if($m.classification -eq 'USEFUL'){
  & python -B (Join-Path $d 'ANA_STUDY_09_CANDIDATE.py') commit --state $paceState --arm $Arm --job $job.job_id --rows $m.native_items | Out-Null
  if($LASTEXITCODE -ne 0){throw 'STUDY_COMMIT_RECONCILE'}
 }
 $result
 } finally {if($res){$res.Dispose()};$req.Dispose();Remove-Variable bytes -ErrorAction SilentlyContinue}
} catch {
 $safe=[ordered]@{at=(Get-Date).ToString('o');stage=$ev.classification;auth_status=$ev.auth_status;auth_retry_after=$ev.auth_retry_after;exception_type=$_.Exception.GetType().FullName;inner_type=if($_.Exception.InnerException){$_.Exception.InnerException.GetType().FullName}else{$null};hresult=$_.Exception.HResult;line=$_.InvocationInfo.ScriptLineNumber;result='NO_GO'}
 $safe | ConvertTo-Json -Compress
 exit 1
} finally {
 Remove-Variable token,user,password,protected,cred,a,serialized,m -ErrorAction SilentlyContinue
 if($http){$http.Dispose()};if($handler){$handler.Dispose()}
 if($work -and (Test-Path $work)){Remove-Item -LiteralPath $work -Recurse -Force}
 $lock.Dispose()
}
