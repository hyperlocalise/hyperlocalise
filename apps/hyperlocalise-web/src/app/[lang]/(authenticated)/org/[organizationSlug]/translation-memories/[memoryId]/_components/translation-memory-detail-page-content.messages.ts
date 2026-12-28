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

export const translationMemoryDetailPageContentMessages = defineMessages({
  loadMemoryFailed: {
    defaultMessage: "Couldn't load the translation memory",
    id: "u6aQx7grmn",
    description: "Fallback error when a translation memory fails to load",
  },
  loadProjectsFailed: {
    defaultMessage: "Couldn't load projects",
    id: "WkKjyM6mgm",
    description: "Fallback error when projects fail to load on the translation memory detail page",
  },
  deleteEntryFailed: {
    defaultMessage: "Couldn't delete the entry",
    id: "mXJe8q33ZW",
    description: "Fallback error when deleting a translation memory entry fails",
  },
  memoryDeleted: {
    defaultMessage: "Translation memory deleted",
    id: "DmZZZy/GYL",
    description: "Toast after a translation memory is deleted from its own page, which then closes",
  },
  loading: {
    defaultMessage: "Loading translation memory...",
    id: "PPgOlD8sry",
    description: "Loading state on the translation memory detail page",
  },
  notFound: {
    defaultMessage: "Translation memory not found.",
    id: "oNrNYjWrTm",
    description: "Empty state when a translation memory cannot be found",
  },
  addEntry: {
    defaultMessage: "Add entry",
    id: "Zb2NG5FzSq",
    description: "Button to add a new translation memory entry",
  },
  importTmxAction: {
    defaultMessage: "Import file",
    id: "mKYgAL4IBI",
    description: "Empty-state button that opens translation memory TMX, XLIFF, XLSX, or CSV import",
  },
  alignAction: {
    defaultMessage: "Align files",
    id: "7AZ1lXBot7",
    description:
      "Menu item and button that open the page that makes memory entries from a file and its translation",
  },
});
