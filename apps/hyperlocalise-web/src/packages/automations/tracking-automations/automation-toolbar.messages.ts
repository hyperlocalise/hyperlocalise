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

export const automationToolbarMessages = defineMessages({
  filterAll: {
    defaultMessage: "All",
    id: "8mDbUiZ1Lc",
    description: "Status filter tab on the automations list that shows every automation",
  },
  filterTypeLabel: {
    defaultMessage: "Type",
    id: "VQ6A5NjwLq",
    description: "Accessible label of the type filter on the automations list",
  },
  filterStatusLabel: {
    defaultMessage: "Status",
    id: "EZJA2vCIbx",
    description: "Accessible label of the status filter on the automations list",
  },
  filterCount: {
    defaultMessage: "{label} {count}",
    id: "8P/z8xum8r",
    description: "Status filter tab with the number of automations it shows, for example Active 3",
  },
  searchPlaceholder: {
    defaultMessage: "Search automations",
    id: "D9w64PZ8DL",
    description: "Placeholder and accessible label of the search box on the automations list",
  },
});
