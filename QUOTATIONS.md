# Quotations and Create invoice (Paralox Hub)

Prepare a quotation from what a client asked for, check it against the private rate card, print it or share its link yourself. Only main admins and people with billing access see it (same rule as Invoices).

**Nothing is switched on yet.** Each step below needs the owner.

## Setup (owner)

1. **Database:** apply `migrations/0010_quotations.sql` (`npx wrangler d1 migrations apply paralox-cms --remote`). Until then, Quotations shows a message asking for it. Nothing else changes.
2. **Rate card** (optional, but needed for suggestions): Hub → Quotations → **Upload rate card**, and choose `private/rate-card/card.json`.
   - That is the same file the encrypted rate card page is made from. It's git-ignored because the repository is public.
   - It's stored in the Hub's database (`settings`, key `rate_card`), visible to billing access only. It is never added to the website code.
   - When the rate card changes, upload it again. Saved quotations keep their prices.
   - Without it, quotations work with typed prices only.
3. **AI wording** (optional, free): set two Cloudflare Pages secrets, then redeploy:
   - `GEMINI_API_KEY`: a key from a Google AI Studio project **with billing not enabled**, so it stays on the free tier and nothing can be charged. (The same key as the expenses bill reader works.)
   - `BILLING_AI_FREE_TIER_OK=yes`: the owner's OK. On the free tier, Google may use what is sent to improve its products.
   - **Sent to Google:** what you type, the names of billing clients and contacts, and the rate card's item names and terms.
   - **Never sent:** rate-card prices, invoice amounts, emails, phone numbers or private notes.
   - Without these secrets, or when the free limit is reached, the Hub's built-in reader is used instead, and the draft says so.
4. Deploy.

## What the AI does, and doesn't do

- **It does:** read a sentence such as "For WPP Media, a professional quotation for a 60 second corporate video for the Sunsilk launch, LKR 350,000", and write a professional subject, line names and descriptions. It also picks the matching rate-card item.
- **It never sets a price.** Each price it returns is checked on the server:
  - a price must be a number you actually typed;
  - or it comes from a rate-card item with one fixed amount, which the Hub fills in itself;
  - or, for invoices, it comes from that client's own previous invoice.
- Anything else is dropped, and the draft tells you how many were dropped.
- Every draft is checked by you before saving. Nothing is ever sent.

## Free-form requests ("we did three static for this client; give an invoice")

Both **Create invoice** and **Create quotation** take the work in your own words.
- **With AI on:** Gemini reads the sentence. It understands agency shorthand ("static" means a static social media post, "reel", "carousel") and writes the line wording. It also picks a rate-card item only when exactly one clearly fits.
- **With AI off, or if it fails:** the built-in reader does the same more simply. It handles number words ("three"), "x3", prices like "LKR 200,000" or "30k each", and leaves out filler words, months and the client's name.
- **"For this client":** use **Create with AI** on a client's page, and that client is used when the sentence names none.
- **Unclear client:** "Elite" when you have Elite Holdings and Elite Motors gives **Which client?** buttons. Nothing is picked for you.
- **Unclear work:** "static" fits a static post and a static web banner at different prices. Each fitting item shows as **Use … · LKR x**, and the line stays unpriced until you choose.
- **Prices:** starting prices ("+"), ranges and "request a quote" are never used as an amount.
- **Wrong page:** if the sentence asks for the other document ("…give a quotation" on Create invoice), a link moves the text across.
- **Manual forms stay:** **Create invoice** on a client's page (the form), and **Start blank** on Create quotation.

## Create invoice (Hub → Invoices → Create invoice)

1. Type who it's for and the month, for example `For Elite Holdings, this month's invoice`.
2. **Prepare invoice.**
   - With no lines typed, the client's **last invoice is repeated** at the same prices. The month in its subtitle and lines is moved on: "November 2026" becomes "December 2026".
   - Its terms, due days and client note are kept too.
   - If a brand is named ("WPP Media, Sunsilk, this month"), only that brand's last invoice is repeated.
   - For new work, add lines with prices: `- 10 static posts at 9,000 each`.
3. **Check it** before adding it. The client can be changed there.
   - Warnings show if the client already has an invoice for that month, if no client was clearly named, or if a line has no price.
4. **Add invoice.** It appears on the client's payment link, as before. Nothing is sent.
5. **Month words:** "this month", "next month", "last month", or a month name (the nearest such month).
6. **Client names:** without AI, write the client's name as it is saved in the Hub, such as "Elite Holdings". With AI, "Elite" is enough when only one client fits.

## Making a quotation

1. **Create quotation**, then type the request: a sentence (with AI on), or one item per line, for example:
   ```
   Quotation for Acme Holdings (Ravi Perera), ravi@acme.example
   - Company website
   - 3 x social media post design @ LKR 8,000
   - Logo design LKR 40,000
   valid 14 days
   ```
2. **Prepare quotation.** A draft opens for you to check; nothing is saved yet. It's marked **AI draft** or **Built-in reader**, and every price follows the same rules either way.
   - With no subject typed, one is written: by the AI, or from the item names.
   - **Company, contact, email, phone:** from the text. An existing billing client is recognised by name and can be chosen from a list.
   - **Quantities:** "3 x …", "… x 3", "qty 3" or a leading "3 …".
   - **Prices you typed are always kept.** "@ 8,000" or "8,000 each" is per item. A plain "LKR 30,000" on "3 posts" is the price for the whole line.
   - **Rate card:** a line with no typed price gets a price only when the card shows **one fixed LKR amount** for that item. Otherwise it stays empty with a note:
     - a range, or a starting price ("+"): choose the amount (there are buttons to use either end);
     - "request a quote" or text-only prices;
     - two different options matching equally;
     - nothing on the card matching;
     - a USD quotation (the card is in LKR, and nothing is converted).
3. **Check and edit** everything: details, lines, prices, units, dates, terms, the note the client sees, and a private note. You can also add lines with **Add from the rate card**.
4. **Save quotation.** It's saved as a draft. Lines without a price show as "To be confirmed" and aren't in the total.

## Printing and sharing

- **Preview & print:** opens the A4 sheet. Print it or save it as a PDF from the browser. Drafts are marked DRAFT.
- **Share:** when every line has a price, **Mark as sent**. This only records it in the Hub. Then:
  - **Copy link** or **Copy message**;
  - **WhatsApp** or **Email:** these open your own app with the message ready, and you press send.
  - **The Hub never sends anything.**
- **The client's link** (`/quote/<token>`):
  - shows the quotation with a Print / Save PDF button;
  - has no payment, bank details or card charge;
  - doesn't open while the quotation is a draft;
  - is hidden from search engines and not cached.
- **Make a new link** replaces the link; the old one stops working.

## Statuses

**Draft**, **Sent**, **Accepted**, **Declined**, **Expired**. A sent quotation past its "valid until" date also shows as expired. Only drafts can be deleted, so sent quotations stay on record.

## Privacy

- **What the client sees:** the quotation only. Never what was typed, the private note, the email or phone, or which prices came from the rate card.
- **Link preview:** a shared link's WhatsApp preview names the quotation and company, with no amounts.
- **Who can see it:** anyone with the link, so share it only with the client.

## Limits (first version)

- **Without AI**, reading is rule-based, so unusual wording may need fixing in the review step. With AI, check the wording too: it may describe the work differently from what was agreed.
- **Free tier limits:** a few requests per minute and a daily cap. When the cap is reached, the built-in reader takes over.
- No tax or discount lines, and no "convert to invoice" yet.
- Clients can't accept online yet: set **Accepted** by hand.
- PDFs come from the browser's print, so they can look slightly different between browsers.

## Tests

`node --test tests/quotations.test.mjs tests/billing-ai.test.mjs tests/billing-freeform.test.mjs` uses a **synthetic** rate card (`tests/fixtures/rate-card.fixture.json`, made-up prices, not the real card). It covers:
- reading instructions, prices and quantities;
- the "never an invented price" rules;
- USD handling, and recognising existing clients;
- billing-only access, saving, editing and status rules;
- the client's link not showing drafts or private fields, and link replacement;
- the printed sheet;
- AI drafts against a fake Gemini (no real calls): prices only as typed, from one fixed card price or from the previous invoice; no card prices, amounts or contact details sent; falling back when the AI fails;
- Create invoice: month words, client names, repeating the last invoice, brands, and duplicate warnings.
