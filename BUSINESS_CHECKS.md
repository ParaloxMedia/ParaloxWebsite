# Business Checks (Paralox Hub → Business Checks)

Every completed **AI Business Check** on the website is saved for the team:
- the business name and location (asked in step 3);
- optional contact details (name, phone/WhatsApp, email);
- the questions **as the visitor saw them** (worded for their business), with each answer;
- the score and the full report they saw.

In the Hub, checks are grouped **by business**: how many reports each business made, each one in full, and a link to that business's tab in the Google Sheet. It's useful to open before a consultation. Everyone with Hub access can see it, like Leads.

## What visitors are told

- Step 3 says that Paralox Media saves these details with their answers and report so the team can follow up, that they're never sent to the AI service, and that they aren't shared.
- The FAQ "What happens to my answers?" says the same, and that they can email info@paraloxmedia.com to have their check deleted.
- **Not sent to the AI:** the business name, location and contact details. The AI still gets the description (with contact details removed) and the answers, as before.
- **No IP address is kept.** Only the country Cloudflare reports (e.g. LK) is saved.
- **A reload doesn't add a second check.** It updates the same one; "report made N times" shows on the check.
- **Limits:** at most 20 saved checks per visitor address every 10 minutes, so a bot can't fill the table.

## Offer, customers and goal

Step 3 of 5 asks what the business offers (products, services, both, or something else or not sure, with an optional note) and who its main customers are (individuals and families, other businesses, both, or not sure yet, with an optional note). The description step adds an optional "What do you want most right now?" choice. None of these change the score. They go to the AI with contact details removed, shape the rules report (one step made for a known offer and audience, a "find out who buys most" step when the owner isn't sure, and a goal puts the matching fixes first), and are saved with the check for Hub, the CSV and the Sheet's "Business type" cell. "Not sure" and "something else" are never turned into facts: a note is quoted as the owner's own words.

## Setup (owner)

1. **Database:** apply `migrations/0011_business_checks.sql` (`npx wrangler d1 migrations apply paralox-cms --remote`). Until then, checks still work for visitors but aren't saved, and the Hub page says so.
   Then `migrations/0012_business_check_context.sql` (same command) for what the business offers, its main customers and the owner's main goal. Until 0012 is applied, checks are still saved and listed, just without those three.
2. **Google Sheet copy** (optional):
   1. In the Business Checks folder in Google Drive, create a new Google Sheet, e.g. "Paralox Business Checks".
   2. In that Sheet: **Extensions → Apps Script**.
   3. Paste `google-apps-script/BusinessChecksSheet.gs` into `Code.gs`.
   4. **Project Settings:** tick "Show appsscript.json manifest file in editor". Then replace `appsscript.json` with `google-apps-script/BusinessChecksSheet.appsscript.json`.
      - Its only permission is `spreadsheets.currentonly`: the script can edit **this one Sheet** and nothing else in your Drive.
   5. **Project Settings → Script properties:** add `SECRET` with a long random value (at least 24 characters, e.g. from a password manager).
   6. **Deploy → New deployment → Web app**: execute as *Me*, access *Anyone*. Authorise it.
      - Google shows the one permission: "View and manage spreadsheets that this application has been installed in".
      - Copy the web app URL (ends in `/exec`).
   7. In Cloudflare Pages, add the secrets:
      - `BC_SHEET_URL`: the web app URL;
      - `BC_SHEET_SECRET`: the same value as `SECRET`.
   8. Redeploy the site.
3. **What the Sheet gets:**
   - an **All checks** tab;
   - **one tab per business**, named after the business;
   - each check as a row: date, business, location, contact, type, team, description, score, area scores, questions and answers, report, and whether AI wrote the report.
   - A reloaded check updates its row instead of adding one.
4. **If the Sheet is unreachable,** the check is still saved in the Hub; only the Sheet copy is missed for that check. When you change the script, deploy it as a **new version** (Manage deployments → Edit → New version).
5. **Database for Drive folders:** apply `migrations/0013_business_check_drive.sql` (same command as above), so Hub can remember each check's folder. Until then, checks are saved as before and Hub says to apply it.
6. **A Google Drive folder per check** (optional, like career Applications):
   1. At script.google.com, create a **new standalone project**, e.g. "Paralox Business Check folders". It is separate from the Sheet script, so that one keeps its one-Sheet permission.
   2. Paste `google-apps-script/BusinessChecksDrive.gs` into `Code.gs`. Show the manifest (Project Settings), then replace `appsscript.json` with `google-apps-script/BusinessChecksDrive.appsscript.json`.
      - Permission: `drive` (Google shows "See, edit, create and delete all of your Google Drive files"). Google has no narrower permission that can add folders inside a folder the script didn't make. In the code, the script only creates folders and files inside `PARENT_ID` and updates folder markers. It never deletes, trashes, moves, renames or shares anything.
   3. **Script properties:** `SECRET` (a new long random value, at least 24 characters, not the Sheet one) and `PARENT_ID` (the id of the existing Business Checks folder: the part after `/folders/` in its link).
   4. **Deploy → New deployment → Web app**: execute as *Me*, access *Anyone*. Authorise it, and copy the `/exec` URL. The Google account deploying it must be able to edit the Business Checks folder.
   5. In Cloudflare Pages, add `BC_DRIVE_URL` (the URL) and `BC_DRIVE_SECRET` (the same value as `SECRET`), then redeploy the site.
7. **What each folder holds:** it is named like `Business name - Town [date] (id tag)` and holds `Business Check report.txt` and `check.json`. They contain the company, and the person, phone and email only when given, plus the business details, score, every question with its answer, and the report. Fields that weren't given are left out.
   - In Hub, each check shows its folder name and **Open Drive folder**. Older checks show **Create Drive folder**. A failure shows the reason and **Try again**.
   - Repeating is safe: a reload, Try again, or a try that stopped part-way updates the same folder. The script never makes a second folder.
   - A file someone else added or edited with the same name is never replaced: the new report goes into a new, dated file next to it.
   - An older try that arrives late never replaces a newer report or status.

## Deleting

- **Delete this check** (on a check in the Hub) removes it from the Hub.
- A copy in the Google Sheet stays until you delete that row there, and its Drive folder stays until you delete it in Drive. The scripts never delete anything.
- Delete all three if a visitor asks to be removed.

## Tests

`node --test tests/business-checks-saved.test.mjs` covers:
- saving, updating on reload, and nothing reaching the AI but the description and answers;
- the Sheet copy and its link, and what happens when the Sheet fails;
- the script's tab names and its one permission;
- the Hub list, a single check and deleting.

It uses a fake database, a fake Gemini and a fake Sheet.
