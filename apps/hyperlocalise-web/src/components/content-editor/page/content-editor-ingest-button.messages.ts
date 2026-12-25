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

export const contentEditorIngestButtonMessages = defineMessages({
  ingestButton: {
    id: "/YdY1bOwtr",
    defaultMessage: "Ingest",
    description: "Button that queues a workspace automation import run from the Content editor",
  },
  ingestQueued: {
    id: "pmbWIp5jA6",
    defaultMessage: "Ingest queued",
    description: "Toast after an automation ingest run is queued",
  },
  ingestFailed: {
    id: "2oxQIZbdGc",
    defaultMessage: "Couldn't start the import",
    description: "Title of the notice when an automation ingest run could not be queued",
  },
  chooseAutomationTitle: {
    id: "PozUnU6K5l",
    defaultMessage: "Ingest with automation",
    description: "Title of the dialog for choosing which automation to ingest",
  },
  chooseAutomationDescription: {
    defaultMessage: "Choose the automation that brings in its content now.",
    id: "fxtmO/Q2V2",
    description: "Description of the ingest automation picker",
  },
  automationRunning: {
    defaultMessage: "Running",
    id: "JLjJw9ZIns",
    description: "Beside an automation that can't be started because it is running now",
  },
});
