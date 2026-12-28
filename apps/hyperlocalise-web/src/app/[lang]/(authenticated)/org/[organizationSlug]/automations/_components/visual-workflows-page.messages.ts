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

export const visualWorkflowsPageMessages = defineMessages({
  deleteTitle: {
    defaultMessage: "Delete {workflowName}?",
    id: "oraj7Rz2r6",
    description: "Title of the delete visual workflow confirmation dialog",
  },
  deleteDescription: {
    defaultMessage:
      "It stops running at once, and its versions and run history go with it. Work it already did stays.",
    id: "79H60v2kxd",
    description: "Delete visual workflow confirmation describing the selected workflow",
  },
  deleteConfirm: {
    defaultMessage: "Delete workflow",
    id: "IayEz5ibH6",
    description: "Confirm button to delete a visual workflow",
  },
  deleteSuccess: {
    defaultMessage: "Workflow deleted",
    id: "YJKHKW9gUY",
    description: "Toast when a visual workflow is deleted successfully",
  },
  deleteFailed: {
    defaultMessage: "Couldn't delete this workflow.",
    id: "jhFSSOtiuC",
    description: "Toast when visual workflow deletion fails",
  },
});
