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

export const projectFilesErrorBoundaryMessages = defineMessages({
  treeFailed: {
    defaultMessage: "Couldn't load files.",
    id: "VT2Yq1/A1s",
    description: "Error title when the project files tree panel fails",
  },
  detailFailed: {
    defaultMessage: "Couldn't load the file preview.",
    id: "lSKE/GyLrm",
    description: "Error title when the project file detail panel fails",
  },
  loadFailedFallback: {
    defaultMessage: "Couldn't load files.",
    id: "cReWM1OhTT",
    description: "Fallback error message when a project files panel fails without details",
  },
  tryAgain: {
    defaultMessage: "Try again",
    id: "uEkaqKbwfV",
    description: "Button to retry loading a failed project files panel",
  },
});
