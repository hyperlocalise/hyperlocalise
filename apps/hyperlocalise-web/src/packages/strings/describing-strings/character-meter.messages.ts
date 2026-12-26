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
  characterCountShort: {
    defaultMessage: "{count, number} / {maxLength, number}",
    id: "9/PFqe5ska",
    description:
      "Characters used out of the most allowed, beside a label that says it is a character limit",
  },
  characterCount: {
    defaultMessage: "{count} / {maxLength} characters",
    id: "m6jiE/qhjy",
    description: "Live character count for the CAT target translation against a max length limit",
  },
  characterMeterWithinLimit: {
    defaultMessage: "Within limit",
    id: "UoGzrmcHW5",
    description: "Character meter status when the CAT target translation fits its character limit",
  },
  characterMeterNearLimit: {
    defaultMessage: "Near limit",
    id: "QsoKChySj6",
    description:
      "Character meter status when the CAT target translation is close to its character limit",
  },
  characterMeterOverLimit: {
    defaultMessage: "{count} over limit",
    id: "UiifS496oN",
    description:
      "Character meter status when the CAT target translation exceeds its character limit by count characters",
  },
  characterMeterNoLimit: {
    defaultMessage: "No limit",
    id: "bD+BiR3Yjm",
    description: "Character meter status when the CAT segment has no character limit",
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
