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

## Deleting

- **Delete this check** (on a check in the Hub) removes it from the Hub.
- A copy in the Google Sheet stays until you delete that row there.
- Delete both if a visitor asks to be removed.

## Tests

`node --test tests/business-checks-saved.test.mjs` covers:
- saving, updating on reload, and nothing reaching the AI but the description and answers;
- the Sheet copy and its link, and what happens when the Sheet fails;
- the script's tab names and its one permission;
- the Hub list, a single check and deleting.

It uses a fake database, a fake Gemini and a fake Sheet.
