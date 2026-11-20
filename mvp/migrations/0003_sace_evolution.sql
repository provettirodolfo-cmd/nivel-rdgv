-- P2: revisions are immutable; 0002 remains the compatible current-reading projection.
-- Identity: source + station + sensor + observation time, never whole-report SHA.
CREATE TABLE IF NOT EXISTS sace_measurement_revisions (
 station_id INTEGER NOT NULL,
 source TEXT NOT NULL CHECK(source='SGB/SACE'),
 source_sensor TEXT NOT NULL,
 observed_at TEXT NOT NULL,
 revision_no INTEGER NOT NULL CHECK(revision_no>=1),
 level_cm REAL NOT NULL CHECK(level_cm>=0 AND level_cm<=2000),
 observed_at_raw TEXT NOT NULL,
 checked_at TEXT NOT NULL,
 evidence_sha256 TEXT NOT NULL,
 evidence_ref TEXT,
 time_basis TEXT NOT NULL,
 ingested_at TEXT NOT NULL,
 PRIMARY KEY(station_id,source,source_sensor,observed_at,revision_no)
);
CREATE INDEX IF NOT EXISTS sace_revisions_lookup
 ON sace_measurement_revisions(station_id,source,observed_at DESC,source_sensor,revision_no DESC);
CREATE TABLE IF NOT EXISTS sace_evidence_receipts (
 station_id INTEGER NOT NULL,
 evidence_sha256 TEXT NOT NULL,
 first_checked_at TEXT NOT NULL,
 source TEXT NOT NULL,
 source_sensor TEXT NOT NULL,
 observed_at TEXT NOT NULL,
 revision_no INTEGER NOT NULL,
 PRIMARY KEY(station_id,evidence_sha256,source_sensor,observed_at)
);
CREATE INDEX IF NOT EXISTS sace_receipts_measurement
 ON sace_evidence_receipts(station_id,source,source_sensor,observed_at,revision_no);
-- On an existing D1, seed v1 from the actual accepted readings before further ingestions.
INSERT OR IGNORE INTO sace_measurement_revisions
 (station_id,source,source_sensor,observed_at,revision_no,level_cm,observed_at_raw,
  checked_at,evidence_sha256,evidence_ref,time_basis,ingested_at)
 SELECT station_id,source,source_sensor,observed_at,1,level_cm,observed_at_raw,
  checked_at,evidence_sha256,evidence_ref,time_basis,ingested_at
 FROM sace_station_published;
INSERT OR IGNORE INTO sace_evidence_receipts
 (station_id,evidence_sha256,first_checked_at,source,source_sensor,observed_at,revision_no)
 SELECT station_id,evidence_sha256,checked_at,source,source_sensor,observed_at,1
 FROM sace_station_published;
