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

export const issueAssigneeMenuMessages = defineMessages({
  assign: {
    defaultMessage: "Assign",
    id: "9Z7hdZq9JE",
    description:
      "Shown in grey where the assignee would be, when a query or job has none. Opens the list of people",
  },
  noAssignee: {
    defaultMessage: "No assignee",
    id: "WaA4AiXpC0",
    description: "Row in the list of people that takes a query or job away from its assignee",
  },
  search: {
    defaultMessage: "Assign to…",
    id: "tqrYRTrMPL",
    description: "Placeholder of the search over people a query or job can be given to",
  },
});
