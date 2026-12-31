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
import type { NearbyString, NearbyStrings } from "./nearby-strings";

const nearby = (
  id: string,
  sourceText: string,
  targetText: string,
  rest: Partial<NearbyString> = {},
): NearbyString => ({
  id,
  key: id,
  sourceText,
  targetText,
  status: targetText ? "reviewed" : "pending",
  isHidden: false,
  ...rest,
});

const strings = [
  nearby("cart.title", "Your basket", "Ihr Warenkorb"),
  nearby("cart.items", "{count} items", "{count} Artikel", { status: "needs_review" }),
  nearby("checkout.back", "Back to the basket", "", { isHidden: true }),
  nearby(
    "checkout.note",
    "We send your order within two working days. Orders placed on a Friday leave our warehouse on Monday, and orders placed before a public holiday leave on the next working day.",
    "Wir versenden Ihre Bestellung innerhalb von zwei Werktagen. Freitags aufgegebene Bestellungen verlassen unser Lager am Montag, vor einem Feiertag aufgegebene am nächsten Werktag.",
  ),
  nearby("checkout.done", "Thank you", "Vielen Dank"),
];

/** Strings around the first two strings of a list, for stories and tests. */
export function nearbyStringsFixture(first: string, second: string): NearbyStrings {
  return {
    strings: new Map(strings.map((string) => [string.id, string])),
    around: new Map([
      [first, { before: ["cart.title", "cart.items"], after: ["checkout.back", second] }],
      [second, { before: [first, "checkout.back"], after: ["checkout.note", "checkout.done"] }],
    ]),
    linkTo: ({ key }) => `https://app.example.com/files?segment=${key}`,
  };
}
