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

export const memoryHeaderMessages = defineMessages({
  backToList: {
    defaultMessage: "Translation memories",
    id: "p/sianUEpZ",
    description: "Back link from translation memory detail to the list page",
  },
  moreActions: {
    defaultMessage: "More translation memory actions",
    id: "f/Vobm5joW",
    description: "Accessible label for the translation memory actions menu",
  },
  importHistory: {
    defaultMessage: "Import/export history",
    id: "Lvrd1itzcD",
    description: "Menu item that opens translation memory import and export history",
  },
  importAction: {
    defaultMessage: "Import",
    id: "5XGfxQ1JbC",
    description: "Menu item that opens translation memory import",
  },
  alignAction: {
    defaultMessage: "Align files",
    id: "7AZ1lXBot7",
    description:
      "Menu item and button that open the page that makes memory entries from a file and its translation",
  },
  findReplaceAction: {
    defaultMessage: "Find and replace",
    id: "gvTtoJTSV4",
    description: "Menu item that opens the find and replace dialog of a translation memory",
  },
  exportAction: {
    defaultMessage: "Export",
    id: "Gk/3MqKNQh",
    description: "Menu item that opens translation memory export",
  },
  sourceWorkspace: {
    defaultMessage: "Workspace",
    id: "6qYMXPCPow",
    description: "Badge for a native workspace translation memory",
  },
  sourceProvider: {
    defaultMessage: "Provider",
    id: "7XjHYDDsku",
    description: "Badge for a provider-managed translation memory",
  },
  entryCount: {
    defaultMessage: "{count, plural, one {# entry} other {# entries}}",
    id: "Duyn8rtSfS",
    description: "How many entries the translation memory holds, in the page header",
  },
  noLocaleCoverage: {
    defaultMessage: "No languages recorded",
    id: "TNUL2bWgr/",
    description: "Fallback when translation memory has no locale coverage",
  },
  projectUsageCount: {
    defaultMessage: "Used by {count, plural, one {# project} other {# projects}}",
    id: "E4QWr+WPf1",
    description: "Button showing how many projects use the translation memory",
  },
  languageCount: {
    defaultMessage: "{count, plural, one {# language} other {# languages}}",
    id: "gqX6kNMJvE",
    description:
      "Button in the translation memory header showing how many languages it covers; opens the list",
  },
  languagesTitle: {
    defaultMessage: "Languages in this memory",
    id: "16glCqvt/9",
    description: "Title of the popover listing every language a translation memory covers",
  },
  analysisAction: {
    defaultMessage: "Match analysis",
    id: "GNWAtN+whA",
    description:
      "Menu item that opens how much of a file the translation memory already translates",
  },
  settingsAction: {
    defaultMessage: "Memory settings",
    id: "KrlMdoYsVu",
    description: "Menu item that opens the settings of a translation memory",
  },
  manageProjects: {
    defaultMessage: "Manage projects",
    id: "lZst8aPnNu",
    description: "Menu item that opens the projects using a translation memory",
  },
  editDetails: {
    defaultMessage: "Edit details",
    id: "LXuBg5ynr7",
    description: "Menu item that edits the name and description of a translation memory",
  },
  deleteMemory: {
    defaultMessage: "Delete memory",
    id: "ChQpbSVpIW",
    description: "Menu item that deletes a translation memory",
  },
  addEntry: {
    defaultMessage: "Add entry",
    id: "Zb2NG5FzSq",
    description: "Button to add a new translation memory entry",
  },
  unreadTitle: {
    defaultMessage: "Provider memory",
    id: "YyWr5Dserj",
    description: "Page heading when the name of a TMS translation memory could not be read",
  },
});
