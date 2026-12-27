-- AI Business Check: what the business offers, who it is for and the owner's main goal, asked before
-- the 12 questions (all optional; '' = not given, so older checks need no change).
-- Until this is applied, checks are still saved without these columns (see saveCheck).
-- Apply with: npx wrangler d1 migrations apply paralox-cms --remote
ALTER TABLE business_checks ADD COLUMN offer TEXT NOT NULL DEFAULT '';            -- product | service | both | other
ALTER TABLE business_checks ADD COLUMN offer_detail TEXT NOT NULL DEFAULT '';     -- the owner's words, only for 'other'
ALTER TABLE business_checks ADD COLUMN audience TEXT NOT NULL DEFAULT '';         -- consumers | businesses | both | unsure
ALTER TABLE business_checks ADD COLUMN audience_detail TEXT NOT NULL DEFAULT '';  -- optional, e.g. "tourists in Galle"
ALTER TABLE business_checks ADD COLUMN goal TEXT NOT NULL DEFAULT '';             -- GOALS key, e.g. customers | time | unsure
