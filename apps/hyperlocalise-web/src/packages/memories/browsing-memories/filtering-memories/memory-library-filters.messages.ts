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
"use client";

import { defineMessages } from "react-intl";

export const memoryLibraryFiltersMessages = defineMessages({
  tmsProjectLabel: {
    defaultMessage: "TMS project",
    id: "+rMSGgCA8X",
    description: "Label for the live TMS project picker field",
  },
  projectLabel: {
    id: "WyLvTUtINE",
    defaultMessage: "Used in project",
    description: "Label of the filter that keeps the translation memories one project uses",
  },
  accessLabel: {
    id: "R8yZ+txcmq",
    defaultMessage: "Your access",
    description:
      "Label of the filter that keeps the translation memories the person can edit, or only view",
  },
  accessEdit: {
    id: "758w4Gldje",
    defaultMessage: "Can edit",
    description: "Access filter option for the translation memories the person can change",
  },
  accessView: {
    id: "Dxj7tmnDVs",
    defaultMessage: "View only",
    description: "Access filter option for the translation memories the person can only read",
  },
  draftsLabel: {
    id: "/XEdE6vtqA",
    defaultMessage: "Drafts",
    description: "Label of the filter that keeps the translation memories with draft entries",
  },
  draftsToReview: {
    id: "oq7pxtI1OW",
    defaultMessage: "Has drafts to review",
    description:
      "The option of the drafts filter: translation memories with entries that wait for a review",
  },
  matchCount: {
    id: "wctSI/xmDV",
    defaultMessage: "{count, plural, one {# memory matches} other {# memories match}}",
    description: "How many translation memories match the search and the filters",
  },
});
