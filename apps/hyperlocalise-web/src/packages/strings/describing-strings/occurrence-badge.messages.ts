"use client";

/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { defineMessages } from "react-intl";

export const occurrenceBadgeMessages = defineMessages({
  occurrences: {
    id: "tty9Qguyd5",
    defaultMessage: "{count, plural, one {# occurrence} other {# occurrences}}",
    description: "Number of identical source occurrences",
  },
  occurrenceBadge: {
    id: "UjdToCr2vA",
    defaultMessage: "×{count}",
    description: "Compact badge for how many identical strings a grouped queue row saves to",
  },
  occurrencesDivergent: {
    id: "VP21W4YIkX",
    defaultMessage:
      "{count, plural, one {# occurrence} other {# occurrences}} with different translations",
    description: "Tooltip on the occurrence badge of a grouped row whose copies disagree",
  },
});
