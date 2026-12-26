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

export const jobsViewSwitchMessages = defineMessages({
  viewModeAriaLabel: {
    defaultMessage: "Jobs view mode",
    id: "9yljEAQK89",
    description: "Accessible label for the row versus board view toggle",
  },
  viewModeRow: {
    defaultMessage: "Row",
    id: "dsAsLnB2MG",
    description: "Button label to show jobs as a list",
  },
  viewModeTable: {
    defaultMessage: "Table",
    id: "3iPta647Mi",
    description: "Shows jobs as a table with the workspace's own fields as columns",
  },
  viewModeBoard: {
    defaultMessage: "Board",
    id: "KG5OUSGbKU",
    description: "Button label to show jobs as a kanban board",
  },
});
