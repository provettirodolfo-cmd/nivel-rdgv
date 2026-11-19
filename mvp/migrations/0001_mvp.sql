-- NIVEL RDGV MVP01, D1, schema para ensaio.
CREATE TABLE IF NOT EXISTS public_snapshots (
 id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL, source_hash TEXT, captured_at TEXT
);
CREATE TABLE IF NOT EXISTS official_station_levels (
 station_id INTEGER NOT NULL,level_cm REAL NOT NULL,observed_at TEXT NOT NULL,
 checked_at TEXT NOT NULL,source TEXT NOT NULL CHECK(source='SGB/SACE'),
 source_url TEXT NOT NULL,evidence_sha256 TEXT NOT NULL,
 PRIMARY KEY(station_id,observed_at)
);
CREATE INDEX IF NOT EXISTS official_station_levels_latest ON official_station_levels(station_id,observed_at DESC);
CREATE TABLE IF NOT EXISTS mvp_subscribers (
 id TEXT PRIMARY KEY,cipher TEXT NOT NULL,iv TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('pending','active','waitlist','unsubscribed')),
 verify_hash TEXT,verify_expires TEXT,unsubscribe_hash TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL,verified_at TEXT,unsubscribed_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS mvp_subscribers_verify ON mvp_subscribers(verify_hash);
CREATE TABLE IF NOT EXISTS mvp_rate (ip_hash TEXT NOT NULL,hour TEXT NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(ip_hash,hour));
CREATE TABLE IF NOT EXISTS mvp_delivery (
 slot TEXT NOT NULL,subscriber_id TEXT NOT NULL REFERENCES mvp_subscribers(id),
 status TEXT NOT NULL CHECK(status IN ('UNCERTAIN','SENT')),
 attempted_at TEXT NOT NULL,accepted_at TEXT,PRIMARY KEY(slot,subscriber_id)
);