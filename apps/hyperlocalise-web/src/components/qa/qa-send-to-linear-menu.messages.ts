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
  chooseTeam: {
    defaultMessage: "Create issues in team",
    id: "xYAEn3Yicl",
    description: "Label above the list of Linear teams to file QA findings in",
  },
  loadingTeams: {
    defaultMessage: "Loading teams…",
    id: "w2cJysSXjy",
    description: "Shown while the Linear teams list loads",
  },
  noTeams: {
    defaultMessage: "No Linear teams found",
    id: "DJwiwpSIjB",
    description: "Shown when the connected Linear account has no teams",
  },
  notConnected: {
    defaultMessage: "Connect your Linear account to send findings there.",
    id: "bGZWnBATti",
    description: "Shown when the person has not connected their Linear account",
  },
  connect: {
    defaultMessage: "Connect Linear",
    id: "ht14cvAcxr",
    description: "Menu item that opens a window to connect the person's own Linear account",
  },
  connectBlocked: {
    defaultMessage: "Allow pop-ups to connect Linear.",
    id: "vqLAgQs0je",
    description: "Toast when the browser blocks the window that connects a Linear account",
  },
  connectError: {
    defaultMessage: "Could not start connecting Linear.",
    id: "Xv8yrFNyc7",
    description: "Toast when the window that connects a Linear account cannot load",
  },
  loadError: {
    defaultMessage: "Could not load Linear teams.",
    id: "EFdSAgjqjW",
    description: "Shown when the Linear teams list fails to load",
  },
  tooMany: {
    defaultMessage: "Select {max} findings or fewer to send them to Linear.",
    id: "w7zFwSBHTs",
    description: "Shown instead of the Linear teams when too many QA findings are selected",
  },
  sent: {
    defaultMessage:
      "Created {count, plural, one {# Linear issue} other {# Linear issues}} in {team}",
    id: "f/GttDI9Xi",
    description: "Toast after QA findings were filed as Linear issues",
  },
  partlySent: {
    defaultMessage:
      "Created {count} of {total} Linear issues in {team}. The findings still selected have no issue.",
    id: "Nz5/t7wEAT",
    description: "Toast when only some QA findings were filed as Linear issues",
  },
  alreadySent: {
    defaultMessage:
      "{count, plural, one {This finding already has a Linear issue} other {These # findings already have a Linear issue}}",
    id: "9k5cj1A3AZ",
    description: "Toast when every QA finding to send had been filed in Linear before",
  },
  sendError: {
    defaultMessage: "Could not create Linear issues.",
    id: "GgaVU1Vn/i",
    description: "Toast when no QA findings could be filed as Linear issues",
  },
  openIssue: {
    defaultMessage: "Open {identifier}",
    id: "HsjxzJIUuM",
    description: "Toast action that opens the Linear issue just created",
  },
});
