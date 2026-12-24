-- Expenses: link a payment to a monthly payment (salary, rent, subscriptions) and the month it
-- covers, and keep the bank or receipt reference. The monthly payments list itself lives in
-- settings (key 'expense_regulars').
-- Apply with: npx wrangler d1 migrations apply paralox-cms --remote
ALTER TABLE expenses ADD COLUMN regular_id TEXT;
ALTER TABLE expenses ADD COLUMN for_month TEXT;            -- YYYY-MM the monthly payment is for
ALTER TABLE expenses ADD COLUMN reference TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS expenses_regular ON expenses (regular_id, for_month);
