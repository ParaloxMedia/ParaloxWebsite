-- Quotations: prepared in Paralox Hub → Quotations (billing access only), from a typed
-- instruction checked against the private rate card, then printed or shared by a private link
-- (/quote/<token>) that the team sends themselves. The Hub never sends anything.
-- The rate card used for suggestions is uploaded in the Hub and kept in settings 'rate_card'.
-- Apply with: npx wrangler d1 migrations apply paralox-cms --remote   (ask before running remotely)
CREATE TABLE IF NOT EXISTS quotations (
  id           TEXT PRIMARY KEY,                -- QUO…
  token        TEXT NOT NULL UNIQUE,            -- the secret part of the quotation's link
  created_at   TEXT NOT NULL,
  created_by   TEXT,
  updated_at   TEXT NOT NULL,
  updated_by   TEXT,
  number       TEXT NOT NULL,                   -- e.g. Q-2026-001
  client_id    TEXT,                            -- an existing billing client, if it is one
  company      TEXT NOT NULL DEFAULT '',        -- who the quotation is for
  contact      TEXT NOT NULL DEFAULT '',
  email        TEXT NOT NULL DEFAULT '',
  phone        TEXT NOT NULL DEFAULT '',
  title        TEXT NOT NULL DEFAULT '',
  currency     TEXT NOT NULL DEFAULT 'LKR',     -- LKR | USD
  amount       REAL NOT NULL DEFAULT 0,         -- total of the priced lines
  issue_date   TEXT,                            -- YYYY-MM-DD
  valid_until  TEXT,                            -- YYYY-MM-DD
  status       TEXT NOT NULL DEFAULT 'draft',   -- draft | sent | accepted | declined | expired
  sent_at      TEXT,                            -- when someone marked it sent (by hand)
  data         TEXT NOT NULL DEFAULT '{}',      -- { items, note, terms } as JSON
  instruction  TEXT NOT NULL DEFAULT '',        -- what was typed (team only)
  notes        TEXT NOT NULL DEFAULT ''         -- private note (team only)
);
CREATE UNIQUE INDEX IF NOT EXISTS quotations_number ON quotations (number);
CREATE INDEX IF NOT EXISTS quotations_created ON quotations (created_at DESC);
