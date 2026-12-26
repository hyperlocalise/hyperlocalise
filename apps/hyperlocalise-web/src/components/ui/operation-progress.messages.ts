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

export const operationProgressMessages = defineMessages({
  count: {
    defaultMessage: "{completed, number} of {total, number}",
    id: "2bBi67Hw0L",
    description: "How far a bulk action is: items finished out of all items",
  },
  bytes: {
    defaultMessage: "{completed} of {total} · {percent}",
    id: "+QYpoBeyfJ",
    description: "How much of an upload was sent, such as 7.5 MB of 11 MB · 68%",
  },
  countSoFar: {
    defaultMessage: "{completed, number} so far",
    id: "RTWTsm7Yr/",
    description: "How many items a bulk action has finished when the total is not known",
  },
  failed: {
    defaultMessage: "{failed, number} failed",
    id: "kP0op6OfaX",
    description: "How many items of a running bulk action have failed so far",
  },
  slow: {
    defaultMessage: "Still working. This can take a minute.",
    id: "8ZF2zsg6vt",
    description: "Shown under a running operation after about ten seconds without a result",
  },
  stop: {
    defaultMessage: "Stop",
    id: "hb4UStBOy2",
    description: "Button that stops a running bulk action. Items already done stay done",
  },
  stopping: {
    defaultMessage: "Stopping…",
    id: "yj6C0PgeEh",
    description: "Stop button of a bulk action while the last request finishes",
  },
  retryFailed: {
    defaultMessage: "Try again",
    id: "RmnZGrXIGV",
    description: "Button in a toast that runs a bulk action again on the items that failed",
  },
});
