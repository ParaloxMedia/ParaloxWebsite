-- Paralox CMS schema (Cloudflare D1).
-- Apply with: npx wrangler d1 migrations apply paralox-cms --remote

-- Edits to site content. A row whose id matches an item already in src/data/
-- patches that item (only the changed fields are stored); any other id is a new item.
CREATE TABLE IF NOT EXISTS content (
  collection TEXT NOT NULL,              -- works | pulse | services | roles
  id         TEXT NOT NULL,
  data       TEXT NOT NULL DEFAULT '{}', -- JSON
  hidden     INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  updated_by TEXT,
  PRIMARY KEY (collection, id)
);

-- Job applications from /careers. CVs and work samples live in R2 under applications/<id>/.
CREATE TABLE IF NOT EXISTS applications (
  id          TEXT PRIMARY KEY,
  created_at  TEXT NOT NULL,
  full_name   TEXT NOT NULL,
  email       TEXT NOT NULL,
  phone       TEXT,
  position    TEXT,
  status      TEXT NOT NULL DEFAULT 'new', -- new | shortlisted | interview | hired | rejected
  notes       TEXT NOT NULL DEFAULT '',
  data        TEXT NOT NULL DEFAULT '{}',  -- every answer from the form, as JSON
  cv_key      TEXT,
  cv_name     TEXT,
  sample_key  TEXT,
  sample_name TEXT,
  updated_at  TEXT
);
CREATE INDEX IF NOT EXISTS applications_created ON applications (created_at DESC);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT
);
