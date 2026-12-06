# Candidate: DPAPI CurrentUser cache. Call only under the existing exclusive worker lock.
Add-Type -AssemblyName System.Security
function Get-AnaCachedToken([string]$Path,[datetimeoffset]$Now=[datetimeoffset]::UtcNow){
 if(-not [IO.File]::Exists($Path)){return $null}
 $clear=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($Path),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
 try{
  $v=[Text.Encoding]::UTF8.GetString($clear)|ConvertFrom-Json
  if([datetimeoffset]::Parse([string]$v.expires_at) -le $Now){return $null}
  if([string]$v.token -notmatch '^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'){throw 'TOKEN_CACHE_INVALID'}
  return [string]$v.token
 }finally{[Array]::Clear($clear,0,$clear.Length);Remove-Variable v -ErrorAction SilentlyContinue}
}
function Set-AnaCachedToken([string]$Path,[string]$Token,[datetimeoffset]$Now=[datetimeoffset]::UtcNow){
 if($Token -notmatch '^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'){throw 'TOKEN_FORMAT'}
 # Conservative margin against the documented 60 minute lifetime.
 $clear=[Text.Encoding]::UTF8.GetBytes((@{token=$Token;expires_at=$Now.AddMinutes(55).ToString('o')}|ConvertTo-Json -Compress))
 try{
  $protected=[Security.Cryptography.ProtectedData]::Protect($clear,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
  $dir=[IO.Path]::GetDirectoryName($Path);[IO.Directory]::CreateDirectory($dir)|Out-Null
  $tmp=Join-Path $dir ('.ana-token-'+[guid]::NewGuid().ToString('N'))
  try{
   [IO.File]::WriteAllBytes($tmp,$protected)
   if([IO.File]::Exists($Path)){
    $backup=$tmp+'.bak'
    try{[IO.File]::Replace($tmp,$Path,$backup)}finally{if([IO.File]::Exists($backup)){[IO.File]::Delete($backup)}}
   }
   else{[IO.File]::Move($tmp,$Path)}
  }finally{if([IO.File]::Exists($tmp)){[IO.File]::Delete($tmp)}}
 }finally{[Array]::Clear($clear,0,$clear.Length);Remove-Variable protected,Token -ErrorAction SilentlyContinue}
}
function Clear-AnaCachedToken([string]$Path){
 if([IO.File]::Exists($Path)){[IO.File]::Delete($Path)}
}
function Test-AnaTokenCache {
 $dir=Join-Path $env:LOCALAPPDATA ('NRDGV_TOKEN_TEST_'+[guid]::NewGuid().ToString('N'))
 $path=Join-Path $dir 'synthetic.dpapi';$now=[datetimeoffset]::UtcNow
 try{
  $fake='TEST.SYNTHETIC.ONLY'
  Set-AnaCachedToken $path $fake $now
  if((Get-AnaCachedToken $path ($now.AddMinutes(54))) -ne $fake){throw 'CACHE_READBACK'}
  if(Get-AnaCachedToken $path ($now.AddMinutes(55))){throw 'CACHE_EXPIRY'}
  if([Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($path)).Contains($fake)){throw 'PLAINTEXT_CACHE'}
  Set-AnaCachedToken $path 'TEST.SYNTHETIC.NEXT' $now
  if((Get-AnaCachedToken $path $now) -ne 'TEST.SYNTHETIC.NEXT'){throw 'CACHE_REPLACE'}
  Clear-AnaCachedToken $path
  if(Get-AnaCachedToken $path $now){throw 'CACHE_INVALIDATION'}
  '{"result":"PASS_OFFLINE","tests":["DPAPI","reuse","expiry","replace","invalidate"],"network_requests":0}'
 }finally{if(Test-Path $dir){Remove-Item -LiteralPath $dir -Recurse -Force}}
}

function Get-AnaCachedTokenAge([string]$Path,[datetimeoffset]$Now=[datetimeoffset]::UtcNow){
 if(-not [IO.File]::Exists($Path)){return $null}
 $clear=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($Path),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
 try{
  $v=[Text.Encoding]::UTF8.GetString($clear)|ConvertFrom-Json
  return [math]::Max(0,($Now-([datetimeoffset]::Parse([string]$v.expires_at).AddMinutes(-55))).TotalSeconds)
 }finally{[Array]::Clear($clear,0,$clear.Length);Remove-Variable v -ErrorAction SilentlyContinue}
}
