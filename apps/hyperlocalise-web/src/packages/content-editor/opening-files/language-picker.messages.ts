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

export const languagePickerMessages = defineMessages({
  targetLocaleAriaLabel: {
    defaultMessage: "Target language",
    id: "+Z3YlXmxWz",
    description: "Accessible label for the CAT header target locale select",
  },
  localePlaceholder: {
    defaultMessage: "Language",
    id: "Cv7guiVSab",
    description: "Placeholder for the CAT header target locale select when empty",
  },
  localeCode: {
    defaultMessage: "({locale})",
    id: "ZBPKpZ5WZT",
    description: "Locale code shown in parentheses next to the locale display name",
  },
  searchLocales: {
    defaultMessage: "Search languages",
    id: "xV5cYoF8Dv",
    description: "Placeholder and label for the search box in the CAT header target locale picker",
  },
  noMatchingLocales: {
    defaultMessage: "No matching languages",
    id: "n6j1KTfhf+",
    description: "Empty state when the CAT header target locale search matches nothing",
  },
});
