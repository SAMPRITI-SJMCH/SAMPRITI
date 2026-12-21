CREATE TABLE IF NOT EXISTS staging_identity (
  id INTEGER PRIMARY KEY CHECK(id=1),
  project TEXT NOT NULL,
  origin TEXT NOT NULL,
  root_id TEXT
);
