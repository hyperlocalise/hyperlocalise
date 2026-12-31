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
// From @formatjs/intl, not react-intl: emails use these messages on the server, and react-intl's
// defineMessages is client-only there.
import { defineMessages, type IntlShape } from "@formatjs/intl";

/** Why more AI credit wasn't bought, as far as people can do something about it. */
export type AutoTopupFailure =
  | "payment_failed"
  | "paused"
  | "monthly_limit"
  | "no_payment_method"
  | "turned_off"
  | "other";

const messages = defineMessages({
  payment_failed: {
    defaultMessage:
      "The card was declined when more AI credit was bought. Check the card in Billing before the credit runs out, because AI features stop then.",
    id: "OVLQeeFCEy",
    description: "Why auto top-up failed, for an admin, in the Inbox and in an email",
  },
  paused: {
    defaultMessage:
      "Several payments for more AI credit failed, so auto top-up is paused. Update the card in Billing before the credit runs out, because AI features stop then.",
    id: "Esr+pd13CW",
    description: "Why auto top-up failed, for an admin, in the Inbox and in an email",
  },
  monthly_limit: {
    defaultMessage:
      "Auto top-up reached its monthly limit, so it buys no more AI credit for now. AI features stop when the credit runs out. You can raise the limit in Billing.",
    id: "zXoINirB2j",
    description: "Why auto top-up failed, for an admin, in the Inbox and in an email",
  },
  no_payment_method: {
    defaultMessage:
      "Auto top-up has no saved card to buy more AI credit with. Add a card in Billing before the credit runs out, because AI features stop then.",
    id: "AX3GpbEjXx",
    description: "Why auto top-up failed, for an admin, in the Inbox and in an email",
  },
  turned_off: {
    defaultMessage:
      "The saved payment method or the settings can't be used to buy AI credit, so auto top-up was turned off. Check them in Billing and turn it on again before the credit runs out, because AI features stop then.",
    id: "p0W+qkw6Mm",
    description: "Why auto top-up failed, for an admin, in the Inbox and in an email",
  },
  other: {
    defaultMessage:
      "Couldn't buy more AI credit. Check auto top-up in Billing before the credit runs out, because AI features stop then.",
    id: "4oURAm97Bh",
    description: "Why auto top-up failed, for an admin, in the Inbox and in an email",
  },
});

/** What happened and what to do. An unknown failure reads as `other`. */
export function formatAutoTopupFailure(
  intl: Pick<IntlShape, "formatMessage">,
  failure: string | null | undefined,
) {
  const known =
    failure && Object.hasOwn(messages, failure) ? (failure as AutoTopupFailure) : "other";
  return intl.formatMessage(messages[known]);
}
