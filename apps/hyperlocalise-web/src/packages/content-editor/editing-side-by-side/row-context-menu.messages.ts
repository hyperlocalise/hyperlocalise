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

export const contentEditorRowContextMenuMessages = defineMessages({
  menuLabel: {
    defaultMessage: "{count, plural, one {String actions} other {Actions for # strings}}",
    id: "9Tgd7YFWBx",
    description:
      "Accessible name of the menu that opens when you right-click a string row in the content editor; count is how many strings it acts on",
  },
  open: {
    defaultMessage: "Open string",
    id: "sHYpkOnV7h",
    description: "Right-click menu item that opens the string to translate it",
  },
  openInLanguage: {
    defaultMessage: "Open in {language}",
    id: "Yk6spFizzx",
    description:
      "Right-click menu item on a translation in the table of all languages: opens the string in that language, such as French",
  },
  selectedStrings: {
    defaultMessage: "{count, plural, one {# selected string} other {# selected strings}}",
    id: "VTWafSFVf/",
    description:
      "First line in the right-click menu while several strings are selected: how many strings it changes",
  },
  approve: {
    defaultMessage: "{count, plural, one {Approve} other {Approve # strings}}",
    id: "7mFpnsZL7D",
    description: "Right-click menu item that approves the translation of one or several strings",
  },
  hide: {
    defaultMessage: "{count, plural, one {Hide string} other {Hide # strings}}",
    id: "r8XhDEDe+i",
    description: "Right-click menu item that hides one or several source strings from translators",
  },
  unhide: {
    defaultMessage: "{count, plural, one {Make string visible} other {Make # strings visible}}",
    id: "/0XfAmwGDX",
    description: "Right-click menu item that makes one or several hidden source strings visible",
  },
  lock: {
    defaultMessage: "{count, plural, one {Lock string} other {Lock # strings}}",
    id: "K0aIGD2Ocd",
    description: "Right-click menu item that locks one or several strings against edits",
  },
  unlock: {
    defaultMessage: "{count, plural, one {Unlock string} other {Unlock # strings}}",
    id: "eD0ziDV2h8",
    description: "Right-click menu item that unlocks one or several strings so they can be edited",
  },
  labels: {
    defaultMessage: "Labels…",
    id: "rmUm2mfhew",
    description:
      "Right-click menu item that opens the dialog to edit the labels of the selected strings",
  },
  characterLimit: {
    defaultMessage: "Character limit…",
    id: "Y1X6qxZtS0",
    description:
      "Right-click menu item that opens the dialog to set one character limit on the selected strings. The limit they share stands beside it",
  },
  deleteComments: {
    defaultMessage: "Delete comments…",
    id: "lWkwLOlH1J",
    description:
      "Right-click menu item that opens the dialog to delete the comments on the selected strings",
  },
  createTask: {
    defaultMessage: "Create job…",
    id: "VmxK6jyKhq",
    description:
      "Right-click menu item that opens the dialog to create a job for the selected strings",
  },
  clearSelection: {
    defaultMessage: "Clear selection",
    id: "uObydUn6/E",
    description: "Right-click menu item that unticks every selected string",
  },
});
