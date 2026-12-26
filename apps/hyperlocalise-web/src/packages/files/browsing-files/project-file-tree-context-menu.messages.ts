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

export const projectFileTreeContextMenuMessages = defineMessages({
  menuLabel: {
    defaultMessage: "Actions for {filename}",
    id: "H39qrqejUz",
    description: "Accessible name of the actions menu for a project file",
  },
  openEditorHint: {
    defaultMessage: "Double-click",
    id: "6XuX7ytGWW",
    description: "Hint next to Open editor saying double-clicking a file does the same",
  },
  fileSettings: {
    defaultMessage: "File settings",
    id: "ntcexjWV8U",
    description:
      "Context menu group that expands to segmentation, placeholder format, and import filter settings",
  },
  moveFile: {
    defaultMessage: "Rename or move",
    id: "4HP2H5FgJE",
    description:
      "Context menu action that renames or moves a project file, keeping its translations",
  },
  deleteFile: {
    defaultMessage: "Delete file",
    id: "80Wtv34wK4",
    description: "Context menu action that asks to confirm, then deletes a project file",
  },
  openEditor: {
    defaultMessage: "Open editor",
    id: "5wHXooUgDo",
    description: "Context menu action to open a project file in the Content Editor",
  },
  translateWithAgent: {
    defaultMessage: "Translate with agent",
    id: "yIJ8L6HdUp",
    description: "Context menu action to translate a project file with an agent",
  },
  importTranslations: {
    defaultMessage: "Import translations",
    id: "8C/ND9Is/i",
    description: "Context menu action to import translations for a project file",
  },
  download: {
    defaultMessage: "Download",
    id: "VWlnmvdHxp",
    description: "Context menu action to download translations for a project file",
  },
  segmentationSettings: {
    defaultMessage: "Segmentation",
    id: "K2NX1my2Js",
    description: "Context menu action to configure SRX segmentation for a native file",
  },
  messageFormatSettings: {
    defaultMessage: "Placeholder format",
    id: "wJXdRoVqtA",
    description: "Context menu action to choose the placeholder syntax used to validate a file",
  },
  importSettings: {
    defaultMessage: "Import filters",
    id: "eKC03Z1B9Y",
    description: "Context menu action to configure HTML, JSON, and Excel import filters",
  },
  hideFile: {
    defaultMessage: "Hide file",
    id: "umU6zdI7mt",
    description:
      "Context menu action a manager uses to hide a file from the Content Editor's files panel for everyone on the project",
  },
  showFile: {
    defaultMessage: "Unhide file",
    id: "Oc1S9VoOVV",
    description:
      "Context menu action a manager uses to bring back a file they hid from the Content Editor's files panel",
  },
  useTranslationAsSource: {
    defaultMessage: "Use translation as source…",
    id: "vVKPwFNVzd",
    description:
      "Context menu action to send a Word file's translation to another project as its source file",
  },
});
