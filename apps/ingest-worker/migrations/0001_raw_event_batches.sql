-- AI Traffic Gravity — D1 Blob-Batch Hot Buffer
-- ZERO secondary indexes! D1 bills per row written + 1 write per indexed column.
-- Storing up to 50 events per JSON blob row scales capacity by ~50x.

CREATE TABLE IF NOT EXISTS raw_event_batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id TEXT NOT NULL,
  site_id TEXT NOT NULL,
  ts_ms INTEGER NOT NULL,
  event_count INTEGER NOT NULL,
  payload_json TEXT NOT NULL
);
