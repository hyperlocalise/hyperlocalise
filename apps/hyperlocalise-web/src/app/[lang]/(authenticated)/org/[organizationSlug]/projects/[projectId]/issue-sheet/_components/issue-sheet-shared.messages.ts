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

export const issueSheetSharedMessages = defineMessages({
  columnTypeText: {
    defaultMessage: "Text",
    id: "hOzGfyBVYH",
    description: "Issue Sheet column type option for short text",
  },
  columnTypeLongText: {
    defaultMessage: "Long text",
    id: "C3zzzmQ5mX",
    description: "Issue Sheet column type option for long text",
  },
  columnTypeSelect: {
    defaultMessage: "Select",
    id: "Qn/UGdy2iq",
    description: "Issue Sheet column type option for a select list",
  },
  columnTypeUserId: {
    defaultMessage: "User ID",
    id: "UAMQfqPAzo",
    description: "Issue Sheet column type option for a user ID",
  },
  emptyValue: {
    defaultMessage: "—",
    id: "wy44X4k96P",
    description: "Placeholder shown when an Issue Sheet cell has no value",
  },
});
