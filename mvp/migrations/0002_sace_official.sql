-- MVP01-B somente ENSAIO: leituras verificadas e estado independente da última consulta.
-- Sem alteração do catálogo original, inscrição, entrega ou snapshot P-B02.
CREATE TABLE IF NOT EXISTS sace_station_published (
 station_id INTEGER NOT NULL,
 source TEXT NOT NULL CHECK (source='SGB/SACE'),
 observed_at TEXT NOT NULL,
 level_cm REAL NOT NULL CHECK (level_cm >= 0 AND level_cm <= 2000),
 observed_at_raw TEXT NOT NULL,
 checked_at TEXT NOT NULL,
 source_url TEXT NOT NULL,
 publication_url TEXT NOT NULL,
 evidence_sha256 TEXT NOT NULL,
 evidence_ref TEXT,
 source_sensor TEXT NOT NULL,
 time_basis TEXT NOT NULL,
 station_name TEXT NOT NULL,
 station_code TEXT,
 warnings_json TEXT NOT NULL DEFAULT '[]',
 ingested_at TEXT NOT NULL,
 PRIMARY KEY(station_id,source,observed_at)
);
CREATE INDEX IF NOT EXISTS sace_latest_idx ON sace_station_published(station_id,observed_at DESC);
CREATE TABLE IF NOT EXISTS sace_station_checks (
 station_id INTEGER PRIMARY KEY,
 checked_at TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('published','unavailable','invalid','source_error')),
 error_code TEXT,
 error_detail TEXT,
 evidence_sha256 TEXT,
 cycle_slot TEXT
);
CREATE TABLE IF NOT EXISTS sace_evidence (
 evidence_sha256 TEXT PRIMARY KEY,
 station_id INTEGER NOT NULL,
 checked_at TEXT NOT NULL,
 body TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sace_cycle_runs (
 cycle_slot TEXT PRIMARY KEY,
 started_at TEXT NOT NULL,
 finished_at TEXT,
 status TEXT NOT NULL CHECK(status IN ('STARTED','FINISHED','PARTIAL','ERROR'))
);