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

export const contentEditorViewMenuMessages = defineMessages({
  trigger: {
    defaultMessage: "View",
    id: "zav6I2MtpJ",
    description: "Label for the Content Editor view options menu trigger",
  },
  triggerAria: {
    defaultMessage: "View options",
    id: "Ps7pQymjZB",
    description: "Accessible label for the Content Editor view options menu trigger",
  },
  sortLabel: {
    defaultMessage: "Sort strings",
    id: "3B3n54tU18",
    description: "Section label for queue sort options in the Content Editor view menu",
  },
  groupingLabel: {
    defaultMessage: "Show strings",
    id: "ru7Wge58fC",
    description: "Section label for grouped or individual string options in the view menu",
  },
  panelsLabel: {
    defaultMessage: "Panels",
    id: "0W8f7Hq7eM",
    description: "Section label for panel visibility toggles in the Content Editor view menu",
  },
  filesPanel: {
    defaultMessage: "Files panel",
    id: "FZ/OkTcJpl",
    description: "View menu toggle that shows or hides the files panel",
  },
  filesLabel: {
    defaultMessage: "Files",
    id: "tzsKa8xL6Z",
    description: "View menu section label for file list options",
  },
  showHiddenFiles: {
    defaultMessage: "Show hidden files",
    id: "eGiW70wkpJ",
    description:
      "View menu toggle that shows or hides files whose strings are all hidden from translators",
  },
});

export const groupingOptionMessages = defineMessages({
  individual: {
    id: "MWGQAGG98v",
    defaultMessage: "Individual strings",
    description: "Individual string view option",
  },
  grouped: {
    id: "xi2pIQrpdh",
    defaultMessage: "Merge identical strings",
    description: "String view option that merges identical source strings into one row",
  },
  projectDefault: {
    id: "SJA7gyKsZV",
    defaultMessage: "Use project default",
    description: "Reset personal grouping preference",
  },
});
