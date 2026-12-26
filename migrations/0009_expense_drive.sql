-- Expenses: the Google Drive folder is read-only. Bills stay where they are in Drive, so the Hub
-- remembers which Drive files it has handled (and which failed and should be tried again).
-- The bill itself is copied into the Hub by expense_inbox / invoice_files, never written to Drive.
-- The scan position (cursor) lives in settings under 'expense_drive_cursor'.
-- Apply with: npx wrangler d1 migrations apply paralox-cms --remote   (ask before running remotely)
CREATE TABLE IF NOT EXISTS expense_drive_files (
  file_id     TEXT PRIMARY KEY,              -- Google Drive file id
  status      TEXT NOT NULL,                 -- done | duplicate | rejected | error | failed
  inbox_id    TEXT,                          -- expense_inbox row it became (done/duplicate)
  name        TEXT NOT NULL DEFAULT '',      -- "month folder / file name", for messages and retries
  mime_type   TEXT,
  size        INTEGER NOT NULL DEFAULT 0,
  attempts    INTEGER NOT NULL DEFAULT 0,    -- failed tries (status error/failed)
  first_seen  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS expense_drive_files_retry ON expense_drive_files (status, updated_at);
