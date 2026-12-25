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

export const removeAssignmentDialogMessages = defineMessages({
  assignmentImpactRunning: {
    defaultMessage: "{experiment} is running. Visitors get this change within a minute.",
    id: "D+YeLkGuaD",
    description: "Warning in the assignment dialog",
  },
  assignmentImpact: {
    defaultMessage: "This change applies to {experiment}.",
    id: "A6Z+LpOLnE",
    description: "Description of the assignment dialog",
  },
  removeTitle: {
    defaultMessage: "Remove {flag} from {variant}?",
    id: "hixBoR05Iw",
    description: "Title of the confirmation for removing a flag from a variant",
  },
  removeWarning: {
    defaultMessage: "To use the flag here again, you need to assign it and enter its value again.",
    id: "mjLobhH4U/",
    description: "Warning in the question that removes a flag from a variant",
  },
  removeConfirm: {
    defaultMessage: "Remove flag",
    id: "lRmJ8tRdFd",
    description: "Button that removes a flag from a variant, in the question before it",
  },
});
