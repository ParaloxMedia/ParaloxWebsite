-- Bank and petty cash card statements, reconciled in Paralox Hub → Statements.
-- The statement file itself is never stored: it is read in the browser. Only the lines the team
-- approves are kept, with what each became (an invoice paid, a new invoice, an expense, a transfer
-- between our own accounts, or not business), so the same line is never counted twice.
-- Apply with: npx wrangler d1 migrations apply paralox-cms --remote
CREATE TABLE IF NOT EXISTS statement_lines (
  id           TEXT PRIMARY KEY,              -- SHA-256 of account, date, time, reference, direction, amount, balance
  account      TEXT NOT NULL,                 -- bank | petty
  account_tail TEXT NOT NULL DEFAULT '',      -- last 4 digits of the account or card, for the team to tell them apart
  entry_date   TEXT NOT NULL,                 -- YYYY-MM-DD
  details      TEXT NOT NULL DEFAULT '',      -- as printed on the statement
  reference    TEXT NOT NULL DEFAULT '',
  direction    TEXT NOT NULL,                 -- in | out
  currency     TEXT NOT NULL DEFAULT 'LKR',
  amount       REAL NOT NULL,
  balance      REAL,
  decision     TEXT NOT NULL,                 -- match_invoice | invoice | expense | match_expense | transfer | not_business
  category     TEXT NOT NULL DEFAULT '',
  record_id    TEXT,                          -- the invoice or expense it became or was matched to
  note         TEXT NOT NULL DEFAULT '',
  approved_at  TEXT NOT NULL,
  approved_by  TEXT
);
CREATE INDEX IF NOT EXISTS statement_lines_date ON statement_lines (account, entry_date);
CREATE INDEX IF NOT EXISTS statement_lines_record ON statement_lines (record_id);

-- What the team decided for a payee before ("Sanjeewa" → Salaries), so next month's lines are
-- suggested the same way. Keyed by direction and the payee in plain words.
CREATE TABLE IF NOT EXISTS statement_rules (
  key        TEXT PRIMARY KEY,                -- "out:sanjeewa"
  decision   TEXT NOT NULL,
  category   TEXT NOT NULL DEFAULT '',
  client_id  TEXT,
  title      TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  updated_by TEXT
);
