-- Expenses: anyone on the Hub uploads a bill (photo or PDF) with what it was for.
-- Main admins and people with billing access see every expense and the profit & loss.
-- Apply with: npx wrangler d1 migrations apply paralox-cms --remote
CREATE TABLE IF NOT EXISTS expenses (
  id            TEXT PRIMARY KEY,
  created_at    TEXT NOT NULL,
  created_by    TEXT NOT NULL,                 -- email of the person who uploaded it
  updated_at    TEXT NOT NULL,
  updated_by    TEXT,
  spent_on      TEXT NOT NULL,                 -- YYYY-MM-DD, the date on the bill
  vendor        TEXT NOT NULL DEFAULT '',      -- who was paid
  category      TEXT NOT NULL DEFAULT 'other',
  title         TEXT NOT NULL DEFAULT '',      -- what it was for
  currency      TEXT NOT NULL DEFAULT 'LKR',   -- LKR | USD
  amount        REAL NOT NULL,
  paid_with     TEXT NOT NULL DEFAULT 'company', -- company | personal (to pay back)
  reimbursed_at TEXT,                          -- when a personal payment was paid back
  file_key      TEXT,                          -- the bill, in invoice_files (parts)
  file_name     TEXT,
  file_type     TEXT,
  notes         TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS expenses_spent ON expenses (spent_on DESC);
CREATE INDEX IF NOT EXISTS expenses_by ON expenses (created_by, spent_on DESC);
