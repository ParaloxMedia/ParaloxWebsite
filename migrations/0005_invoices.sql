-- Invoices: clients get one private link (/pay/<token>) that lists their invoices,
-- which they pay by card (PAYable) or bank transfer. Managed in Paralox Hub → Invoices.
-- Apply with: npx wrangler d1 migrations apply paralox-cms --remote
CREATE TABLE IF NOT EXISTS billing_clients (
  id         TEXT PRIMARY KEY,
  token      TEXT NOT NULL UNIQUE,            -- the secret part of their payment link
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT,
  entity     TEXT NOT NULL DEFAULT 'media',   -- always 'media': invoices are for Paralox Media only
  name       TEXT NOT NULL,                   -- contact person
  company    TEXT NOT NULL DEFAULT '',
  email      TEXT NOT NULL DEFAULT '',
  phone      TEXT NOT NULL DEFAULT '',
  address    TEXT NOT NULL DEFAULT '',
  city       TEXT NOT NULL DEFAULT '',
  country    TEXT NOT NULL DEFAULT 'LKA',     -- ISO 3166 alpha-3, as PAYable expects
  notes      TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS invoices (
  id           TEXT PRIMARY KEY,              -- also sent to PAYable (letters and digits only)
  client_id    TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  updated_by   TEXT,
  number       TEXT NOT NULL,                 -- your invoice number, e.g. PM-2026-014
  title        TEXT NOT NULL DEFAULT '',      -- what it is for
  currency     TEXT NOT NULL DEFAULT 'LKR',   -- LKR | USD
  amount       REAL NOT NULL,                 -- invoice amount, before any online service charge
  issue_date   TEXT,                          -- YYYY-MM-DD
  due_date     TEXT,                          -- YYYY-MM-DD
  status       TEXT NOT NULL DEFAULT 'due',   -- due | checking | paid | refunded | void
  paid_at      TEXT,
  paid_method  TEXT,                          -- card | transfer | cash | other
  paid_amount  REAL,                          -- what was received, service charge included
  fee          REAL,                          -- online service charge collected
  transfer_ref TEXT NOT NULL DEFAULT '',      -- reference the client gave for a bank transfer
  pdf_key      TEXT,
  pdf_name     TEXT,
  notes        TEXT NOT NULL DEFAULT '',
  data         TEXT NOT NULL DEFAULT '{}'     -- card attempts and anything else, as JSON
);
CREATE INDEX IF NOT EXISTS invoices_client ON invoices (client_id, created_at DESC);

-- Invoice PDFs (kept in D1 until an R2 bucket is bound).
CREATE TABLE IF NOT EXISTS invoice_files (
  key        TEXT PRIMARY KEY,
  type       TEXT NOT NULL,
  size       INTEGER NOT NULL,
  data       BLOB NOT NULL,
  created_at TEXT NOT NULL,
  created_by TEXT
);

-- Every payment notification PAYable sends, verified or not, for the record.
CREATE TABLE IF NOT EXISTS payments (
  id          TEXT PRIMARY KEY,
  created_at  TEXT NOT NULL,
  invoice_id  TEXT,
  status_code INTEGER,
  amount      REAL,
  currency    TEXT,
  order_id    TEXT,
  txn_id      TEXT,
  scheme      TEXT,
  card        TEXT,
  verified    INTEGER NOT NULL DEFAULT 0,
  raw         TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS payments_invoice ON payments (invoice_id, created_at DESC);
