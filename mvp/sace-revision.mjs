// P2: version only a changed measurement, never an edited 24-hour report.
const MAX_LEVEL_CM=2000; // bounds identical to official ingest contract
const observationClock=local=>local+'-03:00';
export function observationsFromReport(report,checkedAt){
 const result=new Map();
 for(const row of report.readings){
  const observed_at=observationClock(row.observed_at_local);
  const key=JSON.stringify([row.sensor,observed_at]);
  if(!Number.isFinite(row.level_cm)||row.level_cm<0||row.level_cm>MAX_LEVEL_CM||
    !Number.isFinite(Date.parse(observed_at))||Date.parse(observed_at)>Date.parse(checkedAt))
   continue; // never promote malformed/hypothetical historical values
  const current=result.get(key);
  if(current&&current.level_cm!==row.level_cm)throw Error('INTRA_SENSOR_OBSERVATION_CONFLICT');
  result.set(key,{source_sensor:row.sensor,observed_at,observed_at_raw:row.observed_at_raw,
   level_cm:row.level_cm});
 }
 return [...result.values()];
}
// Atomic, conditional insert: same sensor/time/value => no revision regardless of full-report hash.
// Changed value is append-only revision, but a replay from an older check cannot roll it back.
export function versionStatement(db,stationId,row,{checkedAt,sha,ref,ingestedAt}){
 const src='SGB/SACE',key=[src,stationId,row.source_sensor,row.observed_at];
 const sql=`INSERT INTO sace_measurement_versions
 (source,station_id,source_sensor,observed_at,revision_no,level_cm,
 observed_at_raw,checked_at,evidence_sha256,evidence_ref,ingested_at)
 SELECT ?,?,?,?,
 COALESCE((SELECT MAX(revision_no) FROM sace_measurement_versions
 WHERE source=? AND station_id=? AND source_sensor=? AND observed_at=?),0)+1,
 ?,?,?,?,?,?
 WHERE NOT EXISTS (
 SELECT 1 FROM sace_measurement_versions prev
 WHERE prev.source=? AND prev.station_id=? AND prev.source_sensor=? AND prev.observed_at=?
 AND prev.revision_no=(SELECT MAX(revision_no) FROM sace_measurement_versions
 WHERE source=? AND station_id=? AND source_sensor=? AND observed_at=?)
 AND (prev.level_cm=? OR prev.checked_at>=?)
 )`;
 return db.prepare(sql).bind(...key,...key,row.level_cm,row.observed_at_raw,checkedAt,
   sha,ref,ingestedAt,...key,...key,row.level_cm,checkedAt);
}
