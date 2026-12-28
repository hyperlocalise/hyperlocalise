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

export const contentEditorPushProgressMessages = defineMessages({
  translationPercent: {
    defaultMessage: "{percent}%",
    id: "TavFARAoYK",
    description: "Translated percent shown on a Content editor push dialog row",
  },
  approvalPercent: {
    defaultMessage: "{percent}%",
    id: "qMcssRo5Ql",
    description: "Approved percent shown on a Content editor push dialog row",
  },
  progressLabel: {
    defaultMessage: "Translated {translated}% · Approved {approved}%",
    id: "fcLi/NB58Y",
    description: "Accessible label for translated and approved percentages on a push dialog row",
  },
  progressBarLabel: {
    defaultMessage: "{locale}: Translated {translated}% · Approved {approved}%",
    id: "U4sr4IyxSs",
    description: "Accessible label for a locale progress bar in a Content editor push dialog",
  },
  approveHint: {
    defaultMessage:
      "Only approved translations are pushed. Approve translated strings in the Content editor first.",
    id: "DND9HC6iiD",
    description: "Hint in a Content editor push dialog that translations must be approved first",
  },
  refresh: {
    defaultMessage: "Refresh",
    id: "OiwlgVlbmX",
    description: "Reload mapped items and locale progress in a Content editor push dialog",
  },
  approved: {
    defaultMessage: "Approved",
    id: "leR2uDXg4q",
    description: "Legend of the progress bars in a push dialog: the approved part",
  },
  translated: {
    defaultMessage: "Translated",
    id: "YwmJm5wr7x",
    description: "Legend of the progress bars in a push dialog: translated and not approved yet",
  },
  selectAll: {
    defaultMessage: "Select all",
    id: "2I3CcuYnEC",
    description: "Selects every item in the list of a push dialog that can be pushed",
  },
  clear: {
    defaultMessage: "Clear",
    id: "fg+us7XOud",
    description: "Unselects every item in the list of a push dialog",
  },
  automation: {
    defaultMessage: "Automation",
    id: "8KeFUgygM6",
    description: "Names the field for the automation that a push dialog uses",
  },
  changeAutomation: {
    defaultMessage: "Change automation…",
    id: "fKrgs3tXs6",
    description: "Placeholder of the list of automations in a push dialog",
  },
  ready: {
    defaultMessage: "Ready",
    id: "R0Y1JRv5zQ",
    description: "State of an item in a push dialog: all of its text is approved",
  },
  partlyApproved: {
    defaultMessage: "Partly approved",
    id: "79sMJ+jCkh",
    description: "State of an item in a push dialog: only its approved text is pushed",
  },
  notApproved: {
    defaultMessage: "Nothing approved",
    id: "3LtGfgcU15",
    description: "State of an item in a push dialog that can't be pushed yet",
  },
  failed: {
    defaultMessage: "Last push failed",
    id: "gj+MubOOMX",
    description: "State of an item in a push dialog whose last push went wrong",
  },
  moreLocales: {
    defaultMessage: "Show {count, plural, one {# more language} other {# more languages}}",
    id: "WTTZ5OFRhv",
    description: "Button under the first locales of an item in a push dialog",
  },
  nothingSelected: {
    defaultMessage: "Choose what to push",
    id: "qhfOGbe0rx",
    description: "Beside the buttons of a push dialog while nothing is selected",
  },
  selectedLocales: {
    defaultMessage: "Pushes approved text in {count, plural, one {# language} other {# languages}}",
    id: "bTjDcQtwzB",
    description: "Beside the buttons of a push dialog: what will happen",
  },
});
