CREATE TABLE IF NOT EXISTS submission_folders (
  parent TEXT NOT NULL,
  name TEXT NOT NULL,
  drive_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  PRIMARY KEY (parent, name)
);
CREATE TABLE IF NOT EXISTS submission_uploads (
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  task_id TEXT NOT NULL,
  version TEXT NOT NULL,
  slot INTEGER NOT NULL,
  name TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  mime TEXT NOT NULL,
  drive_id TEXT NOT NULL,
  created INTEGER NOT NULL,
  digest TEXT NOT NULL,
  session_handle TEXT,
  complete INTEGER NOT NULL DEFAULT 0,
  busy_until INTEGER NOT NULL DEFAULT 0,
  UNIQUE (uid, task_id, version, slot)
);
CREATE INDEX IF NOT EXISTS submission_uploads_owner ON submission_uploads(uid, task_id, version);
CREATE TABLE IF NOT EXISTS submission_rate (
  key TEXT PRIMARY KEY,
  bucket INTEGER NOT NULL,
  hits INTEGER NOT NULL
);
