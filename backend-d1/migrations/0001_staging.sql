CREATE TABLE captures (
  capture_key TEXT PRIMARY KEY NOT NULL,
  raw_http_sha256 TEXT NOT NULL,
  provenance TEXT NOT NULL CHECK(json_valid(provenance))
) STRICT;
CREATE INDEX captures_by_hash ON captures(raw_http_sha256);

CREATE TABLE observations (
  source_id TEXT NOT NULL,
  station_code_ana TEXT NOT NULL CHECK(station_code_ana = '56850000'),
  observed_at_raw TEXT NOT NULL,
  variable TEXT NOT NULL CHECK(variable IN ('level','flow','rain')),
  value_sha256 TEXT NOT NULL,
  content_sha256 TEXT NOT NULL,
  payload TEXT NOT NULL CHECK(json_valid(payload)),
  capture_key TEXT NOT NULL REFERENCES captures(capture_key),
  PRIMARY KEY(source_id, station_code_ana, observed_at_raw, variable)
) STRICT, WITHOUT ROWID;
CREATE INDEX observations_by_capture ON observations(capture_key);

CREATE TABLE audit (
  id INTEGER PRIMARY KEY,
  received_at_utc TEXT NOT NULL,
  batch_sha256 TEXT NOT NULL,
  capture_key TEXT NOT NULL REFERENCES captures(capture_key),
  source_id TEXT NOT NULL,
  station_code_ana TEXT NOT NULL,
  observed_at_raw TEXT NOT NULL,
  variable TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK(outcome IN ('INSERTED','DUPLICATE','CONFLICT')),
  incoming_hash TEXT NOT NULL,
  retained_hash TEXT NOT NULL,
  incoming_value_sha256 TEXT NOT NULL,
  retained_value_sha256 TEXT NOT NULL
) STRICT;
CREATE INDEX audit_by_batch ON audit(batch_sha256, id);
