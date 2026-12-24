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

/** What every menu that sends something to a Linear team says. */
export const linearTeamMenuMessages = defineMessages({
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
  openIssue: {
    defaultMessage: "Open {identifier}",
    id: "HsjxzJIUuM",
    description: "Toast action that opens the Linear issue just created",
  },
});
