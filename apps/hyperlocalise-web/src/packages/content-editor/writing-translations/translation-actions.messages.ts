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

export const translationActionsMessages = defineMessages({
  approve: {
    defaultMessage: "Approve",
    id: "0+GXVlndL6",
    description: "Primary action to approve the current CAT translation",
  },
  saveAsDraft: {
    defaultMessage: "Save draft",
    id: "/entAaFkYZ",
    description: "Secondary action to save the current translation without approving it",
  },
  useAiSuggestion: {
    defaultMessage: "Use AI suggestion",
    id: "CGYIg0J4PD",
    description:
      "Menu item on a content editor string that puts the generated AI suggestion into the translation",
  },
  draftAction: {
    defaultMessage: "Save draft",
    id: "4FiXJbyF1T",
    description: "Secondary action to save the current translation as a draft",
  },
});
