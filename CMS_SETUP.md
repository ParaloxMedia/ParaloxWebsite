# Paralox CMS (`/admin`)

The CMS lets the team edit **Works**, **Pulse**, **Services** and **Careers** roles, and review **job applications** (every answer plus the CV and work sample) without touching code. It runs on Cloudflare's free plan, alongside the site on Cloudflare Pages.

| Piece | Cloudflare product | Where in this repo |
| --- | --- | --- |
| Admin panel | Part of the site, at `/admin` | `src/admin/` |
| API | Pages Functions | `functions/` |
| Content edits, applications, leads (CRM) | D1 database `paralox-cms` | `migrations/` |
| Uploaded images and videos, CVs | R2 bucket `paralox-cms` | `uploads/…` (public), `applications/…` (private) |
| Sign-in | Cloudflare Access (Zero Trust) | checked again in `functions/_lib/auth.js` |

## How it works

- **Content.** What's in `src/data/` stays the starting point. Saving an item in the CMS stores only the fields you changed, in D1. A new item is stored in full, and **Hide** takes an item off the site. **Undo all edits** puts an item back to the code version.
- **Publishing.** **Publish** starts a Cloudflare Pages build through a deploy hook. Before building, `scripts/fetch-cms.mjs` downloads every edit from `/api/content` into `src/data/cms.json`, so pages, link previews, the sitemap and `llms.txt` all include it. Builds take about 2–4 minutes.
- **Applications.** The careers form posts to `/api/apply`. The details go to D1 and the files to the private `applications/` folder in R2, where only signed-in admins can download them. When `APPS_SCRIPT_URL` is set, each application is also forwarded to the existing Google Apps Script, so the Drive folder and the confirmation and notification emails keep working. If `/api/apply` isn't available, the form falls back to posting straight to the Apps Script, the way it does today.

## One-time setup

You need to be signed in to the Cloudflare account that hosts the site.

```bash
npx wrangler login
```

### 1. Database (D1)

```bash
npx wrangler d1 create paralox-cms
```

In `wrangler.toml`, uncomment the `[[d1_databases]]` and `[[r2_buckets]]` blocks, and paste the `database_id` it prints in place of `REPLACE_WITH_D1_DATABASE_ID`. Then create the tables:

```bash
npx wrangler d1 migrations apply paralox-cms --remote
```

Run the same command again whenever a new file appears in `migrations/` (for example `0003_leads.sql`, which adds the Leads table). Until then, the Leads page in `/admin` stays empty and can't save, and website enquiries are only emailed.

### 2. File storage (R2), optional

Not needed: images uploaded in the CMS are shrunk in the browser (WebP, at most 1600 px wide) and kept in D1, for free (`migrations/0002_images.sql`). Videos aren't uploaded; paste their address. Set up R2 only if you later want to upload videos or keep application files in Cloudflare.


In the Cloudflare dashboard, open **R2** and turn it on. It asks for a payment card, but the free allowance (10 GB) costs nothing. Then:

```bash
npx wrangler r2 bucket create paralox-cms
```

### Applications from Google Drive

The careers form keeps saving each application to the Drive folder and sending both emails through the Apps Script. The CMS reads those folders and shows every answer, with links to the CV and work sample in Drive. Status and notes are saved in each candidate folder's description.

1. Paste `google-apps-script/Code.gs` into the Apps Script project, then **Deploy → Manage deployments → Edit → Version: New version → Deploy** (the `/exec` URL stays the same).
2. In the script's **Project Settings → Script properties**, add `ADMIN_KEY` with a long random value.
3. In Cloudflare Pages, set the secrets `APPS_SCRIPT_URL` (the `/exec` URL) and `APPS_SCRIPT_ADMIN_KEY` (the same value as `ADMIN_KEY`).

### 3. Match the Pages project name

In `wrangler.toml`, set `name` to your Cloudflare Pages project's exact name (shown in **Workers & Pages**). Pages then picks up the D1 and R2 bindings from the file on the next deploy.

### 4. Sign-in (Cloudflare Access)

1. In **Zero Trust → Access → Applications**, add a **Self-hosted** application named "Paralox CMS".
2. Add two destinations on your domain: path `admin` and path `api/admin`. Add the same two paths on the `*.pages.dev` hostname if you want previews protected too.
3. Add a policy: **Allow**, Include **Emails**: the team members who should have access.
4. Save. On the application's overview, copy the **Application Audience (AUD) tag**.
5. Your team domain is under **Zero Trust → Settings → Custom pages**. It looks like `yourteam.cloudflareaccess.com`.

### 5. Secrets

Set these on the Pages project. You can use **Settings → Variables and Secrets** (type: Secret) or the command line, for example `npx wrangler pages secret put ACCESS_AUD`.

| Name | Value |
| --- | --- |
| `ACCESS_TEAM_DOMAIN` | e.g. `yourteam.cloudflareaccess.com` |
| `ACCESS_AUD` | the AUD tag from step 4 |
| `ADMIN_EMAILS` | optional: comma-separated emails, checked on top of Access |
| `OWNER_EMAILS` | comma-separated main admins. They see everything, including billing, and choose in Hub → Team access who else may see billing. Unset: everyone signed in sees billing |
| `DEPLOY_HOOK_URL` | **Settings → Builds → Deploy hooks**: add one for the production branch and paste its URL |
| `APPS_SCRIPT_URL` | the Apps Script `/exec` URL (`APPLY_ENDPOINT` in `src/data/careers.js`), to keep Drive copies and emails |

Keep these out of `wrangler.toml`: the repository is public.

### 6. Deploy

Merge the `paraloxcms` branch into the production branch, or deploy it. Then open `https://paraloxmedia.com/admin` and sign in with an allowed email.

## Invoices (Paralox Hub → Invoices)

Each billing client gets one private link, `paraloxmedia.com/pay/<token>`, that lists their
invoices. They pay by card through PAYable (the digital service charge in Payment settings,
3.3% by default, is added on the card step only; invoices and the invoice list show the invoice amount) or by bank transfer. Card payments mark themselves paid when
PAYable's notice reaches `/api/payable-notify`; transfers show "Check transfer" until you
confirm them on the client's page.

1. Apply the migration (once): `npx wrangler d1 migrations apply paralox-cms --remote`.
2. Payment settings: set the digital service charge, invoice details and bank details. (Invoices are for Paralox Media only.)
3. Card payments: add the PAYable credentials as Pages secrets (Settings → Variables and
   Secrets, Production), then redeploy. Never put them in the code: this repo is public.
   - `PAYABLE_MEDIA_KEY`, `PAYABLE_MEDIA_TOKEN`: Paralox Media's merchant key and token
     (PAYable portal → Settings → API Integration).
   - `PAYABLE_MODE`: `live` for real payments. Leave it unset to use PAYable's sandbox
     (test cards, no money moves) with sandbox credentials.
   Without credentials the links still work, with bank transfer only.
4. In the PAYable portal, the token must be generated for the domain `paraloxmedia.com`.

Replacing a client's link (client page → Replace link) makes the old one stop working.

## Expenses and profit & loss (Paralox Hub → Finance)

Everyone signed in to the Hub can add expenses with the bill (photo or PDF, up to 10 MB); each
records who added it. People see the expenses they added. Main admins (`OWNER_EMAILS`) and
people with billing access (Team access) see everyone's, mark personal payments as paid back,
and see Profit & loss: invoices marked paid (by the month they were paid, without the card
service charge) minus expenses (by the date on the bill).

One-time: add the expenses tables with
`npx wrangler d1 migrations apply paralox-cms --remote` (migrations `0006_expenses.sql` and
`0007_expense_regulars.sql`). Bills are stored in the database with invoice PDFs.

**Monthly payments** (salaries, rent, subscriptions): finance lists them once (Expenses →
Monthly payments → Set up); each month the list shows which are paid and which still need a slip.

**Reading slips automatically**: add the Pages secret `ANTHROPIC_API_KEY` (an API key from the
Claude Console, console.anthropic.com → API keys), then redeploy. Bank slips, receipts and bills
are then read by Claude (amount, date, payee, reference, category, and which monthly payment it
is) for the person to check before saving. About LKR 4 a slip. Without the key, people type
the details in.

**Free alternative (Gemini)**: bills can instead be read by Google Gemini on its free tier,
saved automatically when every detail is clear and otherwise kept in *Bills to review*, from
uploads or a Google Drive folder (with month subfolders). See [EXPENSES_AI_SETUP.md](EXPENSES_AI_SETUP.md) (uses
migration `0008_expense_inbox.sql`, already applied, and `0009_expense_drive.sql` for the read-only Drive folder, not yet applied).

## Builds

On Cloudflare (`CF_PAGES=1`), a build stops if it can't download the CMS edits, rather than publishing the site without them. A site where the CMS isn't deployed or connected yet is the exception; that never stops a build. Set `CMS_REQUIRED=0` to turn the check off. `CMS_ORIGIN` points the download somewhere other than `https://paraloxmedia.com`.

## Local development

Uncomment the two binding blocks in `wrangler.toml` first; any `database_id` works locally.

```bash
echo 'DEV_ADMIN_EMAIL=you@example.com' > .dev.vars   # signs you in on localhost only
npm run cms:dev                                      # build, local D1 tables, serve on :8788
```

`npm run dev` (Vite) also opens `/admin`, but in preview mode: you can browse everything, but saving is off.

To test a build with real edits from a local CMS: `CMS_ORIGIN=http://localhost:8788 npm run build`.

## Limits and costs

Free plan: D1 has 5 GB and 100k writes a day. R2 has 10 GB and no bandwidth fees. Functions get 100k requests a day, and Access is free for up to 50 users. Large videos are the only thing likely to use up the R2 allowance. Above 10 GB it costs about $0.015 per GB per month.
