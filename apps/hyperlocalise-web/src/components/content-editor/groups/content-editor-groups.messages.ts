"use client";

/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { defineMessages } from "react-intl";

export const groupMessages = defineMessages({
  view: {
    id: "AMsokTw7BJ",
    defaultMessage: "String view",
    description: "Editor string grouping view label",
  },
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
  divergentSaveBlocked: {
    id: "A+0t4PwPV3",
    defaultMessage:
      "These identical strings have different translations. Save each translation separately or use Apply to all.",
    description: "Error when saving a single translation for a grouped row whose copies disagree",
  },
});
