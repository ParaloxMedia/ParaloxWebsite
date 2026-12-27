-- AI Business Check results, one row per completed check, for Paralox Hub → Business Checks.
-- Saved when a visitor's report is made (the page tells them). Contact details only when the visitor
-- chooses to give them; never sent to the AI. No IP address is kept.
-- Apply with: npx wrangler d1 migrations apply paralox-cms --remote
CREATE TABLE IF NOT EXISTS business_checks (
  id            TEXT PRIMARY KEY,               -- made by the visitor's page per check, so a reload updates the same row
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  business_name TEXT NOT NULL DEFAULT '',
  location      TEXT NOT NULL DEFAULT '',
  contact_name  TEXT NOT NULL DEFAULT '',       -- optional
  phone         TEXT NOT NULL DEFAULT '',       -- optional
  email         TEXT NOT NULL DEFAULT '',       -- optional
  business_type TEXT NOT NULL DEFAULT '',
  team          TEXT,
  about         TEXT NOT NULL DEFAULT '',
  score         INTEGER,
  answers       TEXT NOT NULL DEFAULT '{}',     -- { questionId: yes | no | unsure }
  questions     TEXT NOT NULL DEFAULT '{}',     -- { questionId: the wording the visitor saw }
  areas         TEXT NOT NULL DEFAULT '[]',     -- [{ key, score }]
  report        TEXT NOT NULL DEFAULT '{}',     -- the report the visitor saw
  source        TEXT NOT NULL DEFAULT 'rules',  -- ai | rules
  country       TEXT NOT NULL DEFAULT '',       -- from Cloudflare, e.g. LK
  runs          INTEGER NOT NULL DEFAULT 1,     -- how many times the report was made for this check
  sheet_url     TEXT NOT NULL DEFAULT ''        -- link to this business's tab in the Google Sheet, once copied
);
CREATE INDEX IF NOT EXISTS business_checks_name ON business_checks (business_name);
CREATE INDEX IF NOT EXISTS business_checks_created ON business_checks (created_at DESC);
