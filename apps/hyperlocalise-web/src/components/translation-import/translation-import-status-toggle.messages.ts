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

export const translationImportStatusToggleMessages = defineMessages({
  label: {
    defaultMessage: "Approve",
    id: "j+f6MEB67g",
    description:
      "Label of the control that picks which imported rows are approved: changed rows, all rows, or none",
  },
  approveChanged: {
    defaultMessage: "Changed rows",
    id: "O6f69vTmb0",
    description:
      "Import option that approves only rows whose text differs from the current translation",
  },
  approveAll: {
    defaultMessage: "All rows",
    id: "8Mm54Id+jP",
    description: "Import option that approves every imported row, including unchanged ones",
  },
  approveNone: {
    defaultMessage: "None",
    id: "yILyJOAt/9",
    description: "Import option that approves nothing, so changed rows still need review",
  },
  approveChangedHelp: {
    defaultMessage:
      "Rows whose text changed are approved. Unchanged rows keep their status and label.",
    id: "2SVmX9uPhc",
    description: "Help text under the import approval control when Changed rows is picked",
  },
  approveAllHelp: {
    defaultMessage:
      "Every row is approved and ready to download, including rows the file did not change.",
    id: "QwO1K5FdM8",
    description: "Help text under the import approval control when All rows is picked",
  },
  approveNoneHelp: {
    defaultMessage:
      "Rows whose text changed need review in the Content Editor. Unchanged rows keep their status.",
    id: "98bsbC4bQh",
    description: "Help text under the import approval control when None is picked",
  },
});
