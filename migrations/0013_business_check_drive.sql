-- AI Business Check: one Google Drive folder per check (with its report), like career Applications.
-- Made by google-apps-script/BusinessChecksDrive.gs inside the Business Checks Drive folder, when
-- BC_DRIVE_URL / BC_DRIVE_SECRET are set. Older checks start with no folder: Hub can make one.
-- Until this is applied, checks are saved as before and Hub says the folder can't be recorded yet.
-- Apply with: npx wrangler d1 migrations apply paralox-cms --remote
ALTER TABLE business_checks ADD COLUMN drive_status TEXT NOT NULL DEFAULT '';       -- '' (none) | pending | done | failed
ALTER TABLE business_checks ADD COLUMN drive_folder_id TEXT NOT NULL DEFAULT '';
ALTER TABLE business_checks ADD COLUMN drive_folder_name TEXT NOT NULL DEFAULT '';
ALTER TABLE business_checks ADD COLUMN drive_error TEXT NOT NULL DEFAULT '';        -- why the last try failed, for Hub
ALTER TABLE business_checks ADD COLUMN drive_at TEXT NOT NULL DEFAULT '';           -- when the last try started or finished
ALTER TABLE business_checks ADD COLUMN drive_attempt TEXT NOT NULL DEFAULT '';      -- the latest try; an older try finishing late can't overwrite it
