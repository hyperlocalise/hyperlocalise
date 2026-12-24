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
import { defineMessages } from "react-intl";

export const tmEntryPlaceholderCheckMessages = defineMessages({
  allMatch: {
    defaultMessage:
      "{count, plural, one {The placeholder or tag matches the source} other {All # placeholders and tags match the source}}",
    id: "gcQjofTTaO",
    description:
      "Shown under a translation memory entry form when every placeholder and tag of the source is in the translation",
  },
  messageMatches: {
    defaultMessage: "The plural and select branches match the source",
    id: "LrVgPkk1Va",
    description:
      "Shown under a translation memory entry form when an ICU message has the same structure in source and translation",
  },
  mismatchTitle: {
    defaultMessage: "Placeholders and tags do not match",
    id: "otIBYVdwSW",
    description:
      "Heading of the warning about placeholders or tags that differ between source and translation",
  },
  mismatchHint: {
    defaultMessage: "You can still save, but a translation that reuses this entry can break.",
    id: "WLryY5pqp/",
    description: "Explains why a placeholder mismatch in a translation memory entry matters",
  },
  missing: {
    defaultMessage: "Missing from the translation",
    id: "Y/q1Jscnaf",
    description: "Label before the placeholders and tags that the translation does not have",
  },
  extra: {
    defaultMessage: "Not in the source",
    id: "4xWA7S+djj",
    description: "Label before the placeholders and tags that only the translation has",
  },
  insert: {
    defaultMessage: "Insert {token}",
    id: "JL1Wzk7+kZ",
    description: "Button that puts a missing placeholder or tag into the translation",
  },
  remove: {
    defaultMessage: "Remove {token}",
    id: "LwW3sp+BLe",
    description:
      "Button that takes a placeholder or tag that the source does not have out of the translation",
  },
});
