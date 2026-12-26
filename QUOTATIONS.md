# Quotations (Paralox Hub → Quotations)

Prepare a quotation from what a client asked for, check it against the private rate card, print it or share its link yourself. Only main admins and people with billing access see it (same rule as Invoices).

**Nothing is switched on yet.** Each step below needs the owner.

## Setup (owner)

1. **Database:** apply `migrations/0010_quotations.sql` (`npx wrangler d1 migrations apply paralox-cms --remote`). Until then, Quotations shows a message asking for it. Nothing else changes.
2. **Rate card** (optional, but needed for suggestions): Hub → Quotations → **Upload rate card**, and choose `private/rate-card/card.json`.
   - That is the same file the encrypted rate card page is made from. It's git-ignored because the repository is public.
   - It's stored in the Hub's database (`settings`, key `rate_card`), visible to billing access only. It is never added to the website code.
   - When the rate card changes, upload it again. Saved quotations keep their prices.
   - Without it, quotations work with typed prices only.
3. Deploy.

## Making a quotation

1. **New quotation**, then type the request, for example:
   ```
   Quotation for Acme Holdings (Ravi Perera), ravi@acme.example
   - Company website
   - 3 x social media post design @ LKR 8,000
   - Logo design LKR 40,000
   valid 14 days
   ```
2. **Read it.** The Hub reads this itself (no outside AI) and shows a draft to check. It doesn't save anything yet.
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

- Reading is rule-based. Unusual wording may need fixing in the review step, which is why every draft is reviewed before saving.
- No tax or discount lines, and no "convert to invoice" yet.
- Clients can't accept online yet: set **Accepted** by hand.
- PDFs come from the browser's print, so they can look slightly different between browsers.

## Tests

`node --test tests/quotations.test.mjs` uses a **synthetic** rate card (`tests/fixtures/rate-card.fixture.json`, made-up prices, not the real card). It covers:
- reading instructions, prices and quantities;
- the "never an invented price" rules;
- USD handling, and recognising existing clients;
- billing-only access, saving, editing and status rules;
- the client's link not showing drafts or private fields, and link replacement;
- the printed sheet.
