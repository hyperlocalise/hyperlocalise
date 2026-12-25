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

export const workflowAccessMessages = defineMessages({
  workflowCreating: {
    defaultMessage: "Opening the canvas…",
    id: "W2du8IaTWw",
    description: "Shown on the workflow card while a new workflow is being created",
  },
  workflowUpgradeNote: {
    defaultMessage: "Workflows come with a higher plan.",
    id: "rM9rHeG5oE",
    description: "Note on the workflow card when the plan does not include workflows",
  },
  workflowRestrictedNote: {
    defaultMessage: "Ask a workspace admin to build a workflow.",
    id: "eyqY+L+ZXJ",
    description: "Note on the workflow card when the person's role cannot create workflows",
  },
});
