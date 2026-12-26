"use client";

/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
/** A realistic brief for translators, longer than a job's context used to be allowed to be. */
export const longJobContext = `## About this release

This job covers the autumn release of the customer app and the help centre. Marketing announces it on 12 January, so the wording must match the launch page, which legal approved on 3 December.

### Tone

- Friendly and direct. Address the reader informally in German (du) and formally in French (vous) and Japanese (です・ます).
- Short sentences. If the English uses an idiom, translate the meaning, not the image.
- Don't use exclamation marks in error messages.

### Names to keep in English

Acme Pay, Acme Go, Smart Refund, Checkout Links. "Workspace" is translated everywhere except in the URL.

### Legal

The refund text follows the EU rules on distance selling. Keep "14 days" as a number, and don't shorten the sentence about statutory rights. Last quarter's wording is in https://docs.example.com/legal/refund-policy/2026/q4/approved-wording?version=final-revised-12&lang=all

### Length

Buttons have room for about 18 characters on small phones. If the translation is longer, leave a comment on the string and we will change the layout.

1. Checkout strings first, they go live on 5 January.
2. Then the emails.
3. Help centre articles last.

### Questions we already answered

**What is a "drop"?** A limited sale that starts at a set time. Not a delivery and not a fall in price.

**Is "charge" a noun or a verb?** In the billing strings it is a noun. In the settings strings it is what you do with the card reader battery.

**Who is "the team"?** The customer's own team, never our support team.

### Screens that are new

- Checkout: the shipping step now asks for a phone number, because couriers in Japan and Korea call before they deliver.
- Orders: a refund can be split between a card and store credit, so both amounts show on one line.
- Settings: people can choose the language of their receipts, which may differ from the language of the app.
`;
