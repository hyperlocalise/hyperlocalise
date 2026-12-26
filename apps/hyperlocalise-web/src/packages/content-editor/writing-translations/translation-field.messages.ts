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

export const contentEditorTargetEditorMessages = defineMessages({
  icuStructure: {
    defaultMessage: "ICU structure",
    id: "J6dfku2qcD",
    description: "Heading for ICU plural/select structure summary below the CAT target editor",
  },
  targetTranslationAria: {
    defaultMessage: "Target translation",
    id: "7qpCwZIaq2",
    description: "Accessible label for the CAT target translation editor",
  },
  targetPlaceholder: {
    defaultMessage: "Enter translation...",
    id: "3vrwpYmV2v",
    description: "Placeholder for the CAT target translation editor",
  },
  requiredTokens: {
    defaultMessage: "Required tokens",
    id: "zVk2EFJa3O",
    description: "Label for required ICU and placeholder tokens below the CAT target editor",
  },
  insertAllTags: {
    defaultMessage: "Insert all",
    id: "u5m/lFjNPm",
    description:
      "Button after the tokens below the CAT target editor that inserts every tag and placeholder the translation lacks",
  },
  insertAllTagsAria: {
    defaultMessage: "Insert all missing tags and placeholders",
    id: "YJZfE/FXsN",
    description: "Accessible label of the Insert all button below the CAT target editor",
  },
  removeAllTags: {
    defaultMessage: "Remove all",
    id: "zuKHRnsyz4",
    description:
      "Button after the tokens below the CAT target editor that removes every tag and placeholder from the translation",
  },
  removeAllTagsAria: {
    defaultMessage: "Remove all tags and placeholders",
    id: "VKWL+Ri2E9",
    description: "Accessible label of the Remove all button below the CAT target editor",
  },
  icuBlockSummary: {
    defaultMessage: "{arg} · {type}",
    id: "iXddAxYfyx",
    description: "ICU plural/select block argument and type summary in the CAT target editor",
  },
});
