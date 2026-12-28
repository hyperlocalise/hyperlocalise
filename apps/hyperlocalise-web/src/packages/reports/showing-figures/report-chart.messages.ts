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

export const reportChartMessages = defineMessages({
  weekOf: {
    id: "7nK/m58QnJ",
    defaultMessage: "Week of {date}",
    description: "Chart label for a week, by its first day",
  },
  soFar: {
    defaultMessage: "So far",
    id: "MgYBb/9TJ8",
    description: "On a chart's bar for today, this week or this month, which isn't over yet",
  },
  onlyDays: {
    defaultMessage: "Only {days}",
    id: "OcDenY5tR4",
    description:
      "On a chart's bar for a week or month that is partly outside the chosen dates. {days} is the dates it counts, such as Nov 4 – 9",
  },
});
