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

export const qaSendToJiraMenuMessages = defineMessages({
  trigger: {
    defaultMessage: "Send to Jira",
    id: "GEmVoDrvg7",
    description: "Button on the QA findings bar that files the selected findings as Jira issues",
  },
  chooseDestination: {
    defaultMessage: "Create issues in project",
    id: "GuJTEopSLO",
    description: "Label above the list of Jira projects to file QA findings in",
  },
  notConnected: {
    defaultMessage: "Connect your Jira account to send QA issues there.",
    id: "2/9E6YdVTW",
    description: "Shown on the QA page when the person has not connected their Jira account",
  },
  tooMany: {
    defaultMessage: "Select {max} QA issues or fewer to send them to Jira.",
    id: "KwIaM2YWwz",
    description: "Shown instead of the Jira projects when too many QA findings are selected",
  },
  sent: {
    defaultMessage:
      "Created {count, plural, one {# Jira issue} other {# Jira issues}} in {destination}",
    id: "BY3XdGW+V4",
    description:
      "Shown in the bar of selected findings after they were filed as Jira issues in a Jira project",
  },
  partlySent: {
    defaultMessage:
      "Created {count} of {total} Jira issues in {destination}. The QA issues still selected have no Jira issue.",
    id: "nPnHqPi0O7",
    description:
      "Shown in the bar of selected findings when only some QA findings were filed as Jira issues in a Jira project",
  },
  alreadySent: {
    defaultMessage:
      "{count, plural, one {This QA issue already has a Jira issue} other {These # QA issues already have a Jira issue}}",
    id: "6+SubGGQYz",
    description:
      "Shown in the bar of selected findings when every QA finding to send had been filed in Jira before",
  },
  sendError: {
    defaultMessage: "Couldn't create Jira issues.",
    id: "e1bfxRsp3q",
    description: "Toast when no QA findings could be filed as Jira issues",
  },
});
