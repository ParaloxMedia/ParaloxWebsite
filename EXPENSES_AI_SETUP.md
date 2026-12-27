# Gemini (free tier): Business Check and Expenses

Two features use Google Gemini on its **free tier**:

- **Business Check**: the "For your business" tab in the report.
- **Expenses**: bills uploaded in the Hub, or picked up from a Google Drive folder, are read automatically.

Both work without Gemini:

- The Business Check then builds its report from the answers.
- Expenses then works as before: people fill in the details, or Claude reads the slip if `ANTHROPIC_API_KEY` is set.

**Nothing is switched on yet.** Each step below needs the owner. Nothing in the repository creates keys, enables billing or connects Drive.

## Before you start: what the free tier means

- **Free means no billing.** Create the API key in a Google Cloud project **without billing enabled**. The code only lets you choose free-tier text models (`gemini-3.1-flash-lite` by default, or `gemini-2.5-flash-lite`). It uses no paid features: no search grounding, no context caching, no batch.
- **Google may use what you send.** Google's terms say content sent on the free tier may be used to improve Google's products, and people may review it. For that reason:
  - **Business Check:** visitors must tick an opt-in box first. The box sits next to the description field and states this. Phone numbers, emails, links and @handles are removed before anything is sent. Names and contact details from the lead form are never sent.
  - **Expenses:** bills can include account numbers, names and amounts, so reading them needs a second, written OK: `EXPENSE_AI_FREE_TIER_OK=yes`. Without it, bills are never sent to Gemini, even if the key is set. If bills must not be used by Google, leave this off.
- **Free-tier limits are small.** When a limit is reached, Gemini answers "quota":
  - Business Check falls back to the report built from the answers.
  - Expenses sends the bill to **Bills to review**.
  - Nothing is lost, and nothing is charged.

## 1. Gemini API key (owner)

1. In Google AI Studio, create an API key in a project with **no billing account**.
2. In Cloudflare, go to Pages → `paraloxwebsite` → Settings → Variables and secrets. Add these as **secrets**, never in the code:
   - `GEMINI_API_KEY`: the key.
   - *(optional)* `GEMINI_MODEL`: `gemini-3.1-flash-lite` (default) or `gemini-2.5-flash-lite`. Any other value falls back to the default.
3. Redeploy.

After this, the Business Check tailored report goes live for visitors who tick the AI box.

## 2. Expenses: let bills be read (owner)

1. Read the free-tier note above.
2. Add the Pages variable `EXPENSE_AI_FREE_TIER_OK` = `yes`.
3. Database change: `migrations/0008_expense_inbox.sql` is **already applied** to the live database. Don't run it again. It adds:
   - a review queue;
   - where each expense came from (`source`, `source_ref`);
   - a fingerprint of each bill (`file_hash`).
4. Redeploy.

**What happens to an uploaded bill** (Expenses → Upload slips):

- **Fingerprint first.** Each file gets a SHA-256 fingerprint. A bill that was already added from any source is recognised: by hand, by upload, from Drive, or on a retry. It shows as "Already added" and is not added again.
- **Read.** Gemini reads the date, amount, currency, payee, what the payment was for, the reference and the category. It is told to leave out anything it can't see.
- **Saved automatically** only when all of these are true:
  - It is a bill, slip or receipt.
  - The date is clear, within the last ~13 months and not in the future.
  - The amount and currency are clear.
  - The payee or purpose is clear.
  - The category is clear.
  - The reader is confident.
  - No expense with the same amount, currency and date already exists.
  - The usual expense checks pass.
- **Otherwise it waits in Bills to review**, with the reasons shown. Missing values stay empty: the currency is never assumed to be LKR, and no date is made up. The uploader or finance fills them in and saves, or chooses "Not an expense".
- **Access rules are the same as for expenses.** People see and finish their own bills; main admins and people with billing access see everyone's. Salary names only go to the reader for people with billing access.
- **Paid with:** the uploader chooses company money or own money for the batch.

## 3. Expenses: a Google Drive folder (owner)

The Hub reads one Drive folder, and one level of subfolders inside it (usually one per month), through a small Apps Script that can only see that folder.

**Drive is read-only.** The script can only list and download bills. It never moves, renames, deletes, edits or creates anything in Drive, including folders. The Hub keeps its own copy of each bill in its database, and that copy is the one shown in Expenses. The script's manifest asks Google only for **read-only Drive access** (`drive.readonly`), so Google itself blocks any change, even one added to the script by mistake.

```
Bills/                     ← FOLDER_ID
  bill.pdf                 read (left where it is)
  2026-12 December/
    slip.jpg               read (left where it is)
    Processed/             skipped
    Receipts/…             skipped (only one level deep)
  Processed/               skipped
```

`Processed` folders were made by the earlier version of the script, which moved bills after reading them. Those bills are already in the Hub. The new script never creates these folders and skips any that exist.

1. Create a Drive folder for bills, for example *Paralox bills*, or use the existing Bills folder with its month subfolders. Note its ID: the last part of the folder's URL.
2. At script.google.com, create a **new** project. Paste in `google-apps-script/ExpenseBills.gs`.
   - If you already deployed the earlier version, replace its code instead, then do steps 3 to 5 again. The earlier version had full Drive access.
3. Limit the script to read-only access:
   - Go to Project Settings and tick **Show "appsscript.json" manifest file in editor**.
   - Open `appsscript.json` and replace its contents with `google-apps-script/ExpenseBills.appsscript.json`. You can keep your own `timeZone`.
   - The manifest grants only `https://www.googleapis.com/auth/drive.readonly`.
4. Go to Project Settings → Script properties and add:
   - `FOLDER_ID`: the folder ID.
   - `KEY`: a long random string, at least 24 characters. Generate it yourself, and don't reuse the careers key.
5. Deploy → New deployment → Web app. If you are updating the earlier version, use Manage deployments → Edit → New version instead, so the URL stays the same.
   - Execute as **Me**.
   - Who has access: **Anyone**. The key protects it.
   - Approve the permission. Google should ask only to **"See and download all your Google Drive files"**. If it asks to edit, create or delete files, stop: the manifest from step 3 isn't saved.
   - Copy the web app URL (`https://script.google.com/macros/s/…/exec`).
   - To remove the earlier full-access grant, open myaccount.google.com → Security → Third-party connections, remove the old project, then approve the new one.
6. Database change: apply `migrations/0009_expense_drive.sql` **before** deploying this version, with `npx wrangler d1 migrations apply paralox-cms --remote`. Until it is applied, the Drive check answers with a message asking for it. Nothing else is affected.
   - It adds `expense_drive_files`: the Drive files the Hub has handled, and failed ones waiting for a retry.
   - The scan position is kept in `settings` as `expense_drive_cursor`.
7. Add these Cloudflare Pages secrets, then redeploy:
   - `EXPENSE_DRIVE_URL`: the web app URL.
   - `EXPENSE_DRIVE_KEY`: the same key.
   - *(optional)* `EXPENSE_DRIVE_PAID_WITH`: `company` (default) or `personal`. This sets how bills from Drive are marked as paid.

Using the folder:

- Finance sees a **Check Drive folder** button in Expenses.
- Each check reads up to **5 new files**, to stay inside the free limits. It says how many more are waiting.
- **Month subfolders:**
  - Bills are read from the top folder and from each subfolder directly inside it.
  - Folders named **Processed** (any capitals), folders in the trash and anything deeper are skipped.
  - The month folder's name is kept with the bill, e.g. *2026-12 December / slip.jpg*. It shows in Bills to review and in the expense's notes.
  - The folder name is **not** used as the payment date. The date still has to be clear on the bill.
- **Bills stay in Drive.** After a bill is handled (saved, sent to review or recognised as already added), the Hub remembers its Drive file ID. It isn't downloaded or read again.
- **Large folders:**
  - The script lists bills in a fixed order (date created, then ID), 100 per page.
  - Each check looks through up to 10 pages (1,000 bills) and starts where the last check stopped. At the end of the folder it goes back to the start.
  - So every bill is reached, however many are already handled. Below about 1,000 bills, every check looks at the whole folder.
  - The answer says when there's more of the folder still to look through.
- **No duplicates:**
  - Files already handled are skipped by their Drive ID.
  - Every bill also has a fingerprint, so a copy of the same bill in two month folders, or one already added by upload, is added only once.
  - Two checks at the same time still read each bill once.
- **Failures are retried:**
  - If a bill can't be downloaded or read (Drive or the Hub had a problem, or the check was cut off), the next checks try it again first. It doesn't hold up the other bills.
  - After **3** failed checks it is reported as *"add it by hand"*. It's reported again each time a check passes it, so it can't go missing quietly.
  - A bill whose reading was cut off part way is picked up again a few minutes later. If that keeps failing, it goes to **Bills to review** with its copy attached.
  - An expense is created at most once per bill.
- **iPhone photos (HEIC/HEIF)** are read like other photos. After updating `ExpenseBills.gs`, redeploy it (Manage deployments → Edit → New version) so the folder check includes them.
- **HEIC/HEIF with a generic Drive type.** Drive sometimes labels an uploaded `.HEIC` as `application/octet-stream` or with no type (often after a web upload from a Windows PC). Those files are now looked at too, but only when the name ends in `.heic`, `.heif` or `.hif`. The file's own bytes still decide what it is: real HEIC/HEIF is read, a JPEG with a `.HEIC` name is read as JPEG, and anything else (including AVIF) is rejected once with a clear reason. Size, retry and duplicate checks are unchanged. This needs the updated `ExpenseBills.gs` redeployed as a new version.
- **Large photos.** The free reader takes files up to 5 MB. A bigger photo (for example a 48 MP HEIC) is still saved, but goes to Review as too large to read; enter it by hand, or export it smaller (Most Compatible / JPEG) and upload again.
- **Ignored and too-large files:** files that aren't PDFs or images are ignored. Files over 10 MB are reported as too large each time a check passes them, without using up any of the 5 places in a check. They stay where they are, for adding by hand.
- **Folder limit:** the script handles up to **5,000 bills** in the folder and its month folders. Past that it reports an error instead of skipping any. Then point `FOLDER_ID` at a folder with fewer bills.

## Local testing (no real keys, no network)

```
node --test tests/*.test.mjs
```

What the tests use:

- **Business Check tests** (`tests/business-check-ai.test.mjs`) mock Gemini. They cover:
  - no key, no consent, quota, auth, server errors, timeouts, bad and blocked output;
  - input limits and contact details being removed;
  - the model allow-list.
- **Expenses tests** (`tests/expense-inbox.test.mjs`) run the real migrations on an in-memory SQLite database, with synthetic bills and mocked Gemini and Apps Script. They cover:
  - automatic creation and source linkage;
  - duplicates across retries, sources and adding by hand;
  - two uploads of the same bill at once;
  - review, approve and dismiss, and who may see each bill;
  - reader off, quota and errors;
  - Drive: finance only, only list and get asked of Drive, nothing processed twice, the 5-per-check limit.
- **Drive script tests** (`tests/expense-drive-script.test.mjs`) run `ExpenseBills.gs` in a sandbox against a synthetic in-memory Drive, with no Google APIs. In that fake Drive every write method throws, and each test checks the folder is unchanged afterwards. They cover:
  - the manifest granting only `drive.readonly`, and no write calls in the script;
  - listing the top folder plus one level of month folders, in a fixed order;
  - skipping Processed, trashed and deeper folders and files that aren't bills;
  - refusing every action except list and get, and refusing files outside the folder, oversized files and bad IDs;
  - the key check, pages of 100 with a cursor, and the 5,000-bill limit;
  - full Hub checks over the fake folder:
    - month labels, and a copy in two months caught by its fingerprint;
    - oversized files not using up places;
    - working through 230 files five at a time, and past 1,000 handled files;
    - late and back-dated files being found;
    - failed downloads retried without blocking others, then reported after 3 tries;
    - checks cut off part way, and two checks at once: nothing lost, nothing twice;
    - rows from the earlier version not read again;
    - a bill whose reading was cut off every time going to review.

To click through the Hub locally against a **mock** Gemini instead of Google, set `GEMINI_API_BASE=http://127.0.0.1:<port>`. Only `localhost` and `127.0.0.1` addresses are accepted. Use a dummy `GEMINI_API_KEY` with it.

## Known limits

- **Rate limit:** the Business Check limit per visitor (5 reports per 10 minutes) is kept per worker instance, so it is best effort. Gemini's own free quota is the hard stop.
- **Edited Drive files:** a Drive file edited after it was picked up is not read again. The Hub keeps the copy it made first.
- **Deleted or moved Drive files:** once a bill is copied into the Hub, deleting or moving it in Drive doesn't change the expense. A file that fails and is then removed from the folder uses up its tries and is reported once more as "add it by hand".
- **Very large folders:** above about 1,000 bills, a new bill can take a few checks to be reached. Each check lists the whole folder in the script, so checks get slower as the folder grows. The hard limit is 5,000 bills.
- **Deleted expenses:** if an expense created from a bill is deleted, the bill's fingerprint stays. Uploading the same file again shows "Already added"; add it by hand if needed.
- **Big phone photos:** photos over 5 MB are made smaller before upload. The same photo sent by upload and through Drive then has different fingerprints. The amount, currency and date check still sends the second one to review.
