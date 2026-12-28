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

export const issueAssigneePickerMessages = defineMessages({
  unassigned: {
    defaultMessage: "Unassigned",
    id: "YDpITGOpDT",
    description: "Assignee picker option to clear the assignee",
  },
  triggerAria: {
    defaultMessage: "Select assignee",
    id: "YspwpitZs7",
    description: "Accessible label for the assignee picker trigger",
  },
});
