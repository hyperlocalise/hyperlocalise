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

export const qaSendToLinearMenuMessages = defineMessages({
  trigger: {
    defaultMessage: "Send to Linear",
    id: "g61fLD4F1a",
    description: "Button on the QA findings bar that files the selected findings as Linear issues",
  },
  chooseDestination: {
    defaultMessage: "Create issues in team",
    id: "xYAEn3Yicl",
    description: "Label above the list of Linear teams to file QA findings in",
  },
  notConnected: {
    defaultMessage: "Connect your Linear account to send QA issues there.",
    id: "glxNFshevL",
    description: "Shown when the person has not connected their Linear account",
  },
  tooMany: {
    defaultMessage: "Select {max} QA issues or fewer to send them to Linear.",
    id: "4j60vz2tTF",
    description: "Shown instead of the Linear teams when too many QA findings are selected",
  },
  sent: {
    defaultMessage:
      "Created {count, plural, one {# Linear issue} other {# Linear issues}} in {destination}",
    id: "N5Rv7lj35v",
    description: "Shown in the bar of selected findings after they were filed as Linear issues",
  },
  partlySent: {
    defaultMessage:
      "Created {count} of {total} Linear issues in {destination}. The QA issues still selected have no Linear issue.",
    id: "fBZeEK+H9P",
    description:
      "Shown in the bar of selected findings when only some QA findings were filed as Linear issues",
  },
  alreadySent: {
    defaultMessage:
      "{count, plural, one {This QA issue already has a Linear issue} other {These # QA issues already have a Linear issue}}",
    id: "kZv5Q2IXE5",
    description:
      "Shown in the bar of selected findings when every QA finding to send had been filed in Linear before",
  },
  sendError: {
    defaultMessage: "Couldn't create Linear issues.",
    id: "PVss/EH/xK",
    description: "Toast when no QA findings could be filed as Linear issues",
  },
});
