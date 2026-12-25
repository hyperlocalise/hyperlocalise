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

export const runStatusBadgeMessages = defineMessages({
  runStatusQueued: {
    defaultMessage: "Queued",
    id: "x8HYMdg8Zs",
    description: "Automation run status badge for queued",
  },
  runStatusRunning: {
    defaultMessage: "Running",
    id: "2QksXdo4Pa",
    description: "Automation run status badge for running",
  },
  runStatusSucceeded: {
    defaultMessage: "Succeeded",
    id: "N9BYBbfFW0",
    description: "Automation run status badge for succeeded",
  },
  runStatusFailed: {
    defaultMessage: "Failed",
    id: "ImJlsQdxZz",
    description: "Automation run status badge for failed",
  },
  runStatusCancelled: {
    defaultMessage: "Cancelled",
    id: "jbZqr4hs7O",
    description: "Automation run status badge for cancelled",
  },
  runStatusNeedsAttention: {
    defaultMessage: "Needs attention",
    id: "cMXc3l64ci",
    description: "Workflow run status badge for a run that waits for a person to look at it",
  },
  runStatusSkipped: {
    defaultMessage: "Skipped",
    id: "rDkQbK1OIB",
    description: "Automation run status badge for skipped",
  },
});
