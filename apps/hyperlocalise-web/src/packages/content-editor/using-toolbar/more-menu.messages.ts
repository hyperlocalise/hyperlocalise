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

export const contentEditorOverflowMenuMessages = defineMessages({
  triggerAria: {
    defaultMessage: "More actions",
    id: "x2Cfa/aUUM",
    description: "Accessible label for the Content Editor overflow actions menu",
  },
  downloadFilteredView: {
    defaultMessage: "Download filtered view…",
    id: "cx3+OxbAb3",
    description: "Overflow menu item that opens the filtered export dialog",
  },
  copyTranslation: {
    defaultMessage: "Copy whole translation",
    id: "EP4lY52EHR",
    description:
      "Overflow menu item that copies every translation of the open file as text, also those the list doesn't show",
  },
  importBilingualFile: {
    defaultMessage: "Import bilingual file…",
    id: "cxb+FsoLJb",
    description: "Overflow menu item that opens the bilingual file re-import dialog",
  },
  findReplace: {
    defaultMessage: "Find and replace…",
    id: "vtrfDmXmCU",
    description: "Overflow menu item that opens the find and replace dialog",
  },
  fileActivity: {
    defaultMessage: "File activity",
    id: "c2QYSQJf6k",
    description: "Overflow menu item that opens the file activity log",
  },
  keyboardShortcuts: {
    defaultMessage: "Keyboard shortcuts",
    id: "FhEjxRttwc",
    description: "Overflow menu item that opens the keyboard shortcuts dialog",
  },
});
