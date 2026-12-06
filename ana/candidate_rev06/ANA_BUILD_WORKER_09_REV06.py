"""Generate a parameterized homologation worker from the verified focal.
Does not activate production, perform requests or change the original.
"""
import hashlib,pathlib, json
from ANA_RECONCILE_QUEUE_09_REV06 import D
src=D/'ANA_FOCAL_09_REV05.ps1'
raw=src.read_bytes()
assert hashlib.sha256(raw).hexdigest()=='5761bda87204b0a7f1d3561a4ecc2c1009a96957ec9b9ffb04d4a3e7431338b7'
s=raw.decode('utf-8-sig')
s=s.replace('# Focal homologation only, one request at a time; no production schedule.',"""# Parameterized single-request homologation worker. No production scheduling.
param([Parameter(Mandatory=$true)][string]$JobFile,[switch]$ValidateOnly)""",1)
start=s.index(' $jobJson=& python')
end=s.index('function Classify',start)
s=s[:start]+''' $jobJson=& python -B (Join-Path $d 'ANA_VALIDATE_JOB_09_REV06.py') $JobFile
 if($LASTEXITCODE -ne 0){throw 'ADAPTER_VALIDATION_FAILED'}
 } finally {Pop-Location}
 $job=$jobJson|ConvertFrom-Json
 if(Test-Path (Join-Path (Join-Path $o 'manifests') $job.job_id)){throw 'ALREADY_RECORDED_RECONCILE'}
 if($ValidateOnly){[pscustomobject]@{result='PASS_VALIDATE_ONLY';job_id=$job.job_id;station=$job.station;product=$job.product}|ConvertTo-Json -Compress; return}
'''+s[end:]
s=s.replace("$meta.kind='FOCAL_REV05'","$meta.kind='PARAMETERIZED_HOMOLOGATION_REV06'")
# Preserve lock, authentication, capacity checks, raw, readback, and cleanup.
p=D/'ANA_WORKER_09_REV06.ps1'
out=s.encode('utf-8-sig')
with p.open('xb') as f:f.write(out)
assert p.read_bytes()==out
print(json.dumps(dict(worker=str(p),sha256=hashlib.sha256(out).hexdigest(),production=False)))
