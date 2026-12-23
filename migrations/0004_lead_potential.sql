-- Lead potential from the Business Check and project enquiry: high | potential | low |
-- unrated, worked out by comparing the budget with the starting prices set in the portal
-- (settings key 'lead_rules'). Apply with: npx wrangler d1 migrations apply paralox-cms --remote
ALTER TABLE leads ADD COLUMN potential TEXT;
