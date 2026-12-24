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

export const qaBreakdownMessages = defineMessages({
  label: {
    defaultMessage: "Breakdown of findings",
    id: "BC38SNG0Gi",
    description:
      "Accessible name of the column beside the QA findings with counts per check and language",
  },
  showAll: {
    defaultMessage: "Show all {count}",
    id: "Op+wfaPL/P",
    description: "Button that shows every row of a QA breakdown, such as all languages",
  },
  showFewer: {
    defaultMessage: "Show fewer",
    id: "/aMeXS64Ip",
    description: "Button that shortens a QA breakdown to its largest rows again",
  },
  countsNote: {
    defaultMessage: "Counts include ignored and fixed findings.",
    id: "Ns/jUAvkaD",
    description: "Note under the QA breakdown: its counts cover findings of every review status",
  },
  others: {
    defaultMessage: "{count} more",
    id: "UXD/crS73Z",
    description: "QA overview: the grey part of a split bar that sums the smaller rows",
  },
});
