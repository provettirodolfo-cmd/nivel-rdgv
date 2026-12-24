-- P2: add append-only per-observation versions; preserve the existing public projection.
-- D1 operational migration must precede any Worker release using this table.
CREATE TABLE IF NOT EXISTS sace_measurement_versions (
 source TEXT NOT NULL CHECK(source='SGB/SACE'),
 station_id INTEGER NOT NULL,
 source_sensor TEXT NOT NULL,
 observed_at TEXT NOT NULL,
 revision_no INTEGER NOT NULL CHECK(revision_no>=1),
 level_cm REAL NOT NULL CHECK(level_cm>=0 AND level_cm<=2000),
 observed_at_raw TEXT NOT NULL,
 checked_at TEXT NOT NULL,
 evidence_sha256 TEXT NOT NULL,
 evidence_ref TEXT,
 ingested_at TEXT NOT NULL,
 PRIMARY KEY(source,station_id,source_sensor,observed_at,revision_no)
);
CREATE INDEX IF NOT EXISTS sace_measurement_versions_lookup
 ON sace_measurement_versions(station_id,observed_at,source_sensor,revision_no DESC);
-- Existing published rows are v1 baselines: no deletion or rewrite of historical rows.
INSERT OR IGNORE INTO sace_measurement_versions
 (source,station_id,source_sensor,observed_at,revision_no,level_cm,
  observed_at_raw,checked_at,evidence_sha256,evidence_ref,ingested_at)
SELECT source,station_id,source_sensor,observed_at,1,level_cm,
 observed_at_raw,checked_at,evidence_sha256,evidence_ref,ingested_at
FROM sace_station_published;
