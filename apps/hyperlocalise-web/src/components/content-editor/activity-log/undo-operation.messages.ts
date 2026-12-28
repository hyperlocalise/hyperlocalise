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

export const undoOperationMessages = defineMessages({
  failed: {
    defaultMessage: "Couldn't undo the change.",
    id: "8O4XoaZDm2",
    description:
      "Shown where someone pressed Undo on a job or a change to many strings, when it fails",
  },
  tooLarge: {
    defaultMessage: "This change touched too many strings to undo at once.",
    id: "HRLRGTZLmw",
    description: "Reason under a failed undo of a job or a change to many strings",
  },
});
