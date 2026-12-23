-- CRM: enquiries from the website's Contact and Founder forms, plus leads added by hand
-- in /admin → Leads. Apply with: npx wrangler d1 migrations apply paralox-cms --remote
CREATE TABLE IF NOT EXISTS leads (
  id         TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL DEFAULT '',
  phone      TEXT NOT NULL DEFAULT '',
  company    TEXT NOT NULL DEFAULT '',
  source     TEXT NOT NULL DEFAULT 'manual',  -- contact | founder | manual
  interest   TEXT NOT NULL DEFAULT '',        -- services or topic they asked about
  message    TEXT NOT NULL DEFAULT '',
  stage      TEXT NOT NULL DEFAULT 'new',     -- new | contacted | proposal | won | lost
  value      REAL,                            -- expected deal value (USD)
  follow_up  TEXT,                            -- YYYY-MM-DD
  notes      TEXT NOT NULL DEFAULT '',
  data       TEXT NOT NULL DEFAULT '{}'       -- anything else the form sent, as JSON
);
CREATE INDEX IF NOT EXISTS leads_created ON leads (created_at DESC);
