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

export const characterMeterMessages = defineMessages({
  charactersLeft: {
    defaultMessage: "{count, number} left",
    id: "p8xo7u9ION",
    description:
      "How many more characters a translation may have before it reaches its character limit. Very little room, beside a small bar",
  },
  charactersOver: {
    defaultMessage: "{count, number} over",
    id: "WmtXSvbobf",
    description:
      "How many characters a translation is over its character limit. Very little room, beside a small bar or at the end of a table row",
  },
  charactersOverLimit: {
    defaultMessage:
      "{count, plural, one {# character} other {# characters}} over the limit of {maxLength, number}.",
    id: "3KGz64jtJd",
    description: "What is wrong with a translation that is longer than its character limit",
  },
  characterCount: {
    defaultMessage: "{count, number} / {maxLength, number}",
    id: "6Dd1j2XAok",
    description:
      "Characters used out of the most allowed, after how many are left or over the limit",
  },
  characterCountOnly: {
    defaultMessage: "{count, plural, one {# character} other {# characters}}",
    id: "ugnDWUHM3a",
    description: "Live character count for the CAT target translation when no max length is set",
  },
  characterCountAria: {
    defaultMessage: "{count} of {maxLength} characters used",
    id: "+jUwPCSypy",
    description: "Accessible label for the CAT target translation character counter",
  },
  characterCountOnlyAria: {
    defaultMessage: "{count, plural, one {# character used} other {# characters used}}",
    id: "m+/kpHLIY7",
    description: "Accessible label for the CAT target character counter without a max length",
  },
});
