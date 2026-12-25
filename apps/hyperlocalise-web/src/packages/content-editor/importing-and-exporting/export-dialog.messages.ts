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

export const contentEditorExportDialogMessages = defineMessages({
  title: {
    defaultMessage: "Download filtered view",
    id: "YNEVk3jydD",
    description: "Title of the Content Editor filtered export dialog",
  },
  description: {
    defaultMessage: "Exports the strings that match the current filter: {filter}.",
    id: "6InUvYkWGX",
    description: "Description of the Content Editor filtered export dialog",
  },
  formatLabel: {
    defaultMessage: "File format",
    id: "CIDv8dNyhc",
    description: "Label for the export format choices in the filtered export dialog",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "Mt2FErfqOi",
    description: "Closes the filtered export dialog without downloading",
  },
  download: {
    defaultMessage: "Download",
    id: "RcXQkSHSjo",
    description: "Starts the filtered export download",
  },
});
