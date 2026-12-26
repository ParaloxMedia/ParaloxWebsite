-- Expenses: bills read automatically (uploaded in the Hub or picked up from a Google Drive folder).
-- Every bill goes through expense_inbox first. When the reader is sure of every required detail
-- the expense is created at once; otherwise the bill waits in Review for a person to finish it.
-- file_hash (SHA-256 of the file) stops the same bill being added twice, from any source.
-- Apply with: npx wrangler d1 migrations apply paralox-cms --remote   (ask before running remotely)
ALTER TABLE expenses ADD COLUMN source TEXT NOT NULL DEFAULT 'manual';   -- manual | upload | drive
ALTER TABLE expenses ADD COLUMN source_ref TEXT;                         -- inbox id it came from
ALTER TABLE expenses ADD COLUMN file_hash TEXT;                          -- SHA-256 of the bill
CREATE UNIQUE INDEX IF NOT EXISTS expenses_file_hash ON expenses (file_hash) WHERE file_hash IS NOT NULL;

CREATE TABLE IF NOT EXISTS expense_inbox (
  id           TEXT PRIMARY KEY,
  created_at   TEXT NOT NULL,
  created_by   TEXT NOT NULL,                  -- who uploaded it, or who ran the Drive check
  updated_at   TEXT NOT NULL,
  source       TEXT NOT NULL,                  -- upload | drive
  source_ref   TEXT,                           -- Google Drive file id (drive only)
  source_name  TEXT NOT NULL DEFAULT '',       -- file name as it was uploaded or in Drive
  file_hash    TEXT NOT NULL,
  file_key     TEXT,                           -- the bill, in invoice_files (parts)
  file_type    TEXT,
  paid_with    TEXT NOT NULL DEFAULT 'company',
  status       TEXT NOT NULL DEFAULT 'pending', -- pending | processing | review | created | dismissed
  extracted    TEXT NOT NULL DEFAULT '{}',     -- what the reader found (JSON)
  issues       TEXT NOT NULL DEFAULT '[]',     -- why it needs review (JSON list of codes)
  expense_id   TEXT,
  attempts     INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS expense_inbox_hash ON expense_inbox (file_hash);
CREATE UNIQUE INDEX IF NOT EXISTS expense_inbox_source ON expense_inbox (source, source_ref) WHERE source_ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS expense_inbox_status ON expense_inbox (status, created_at DESC);
