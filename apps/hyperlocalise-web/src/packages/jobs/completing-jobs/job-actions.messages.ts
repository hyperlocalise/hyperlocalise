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

export const jobActionsMessages = defineMessages({
  openInProvider: {
    defaultMessage: "Open in {providerKind}",
    id: "onLY1zBVa5",
    description: "Button label to open the job in the external TMS provider",
  },
  retrying: {
    defaultMessage: "Retrying…",
    id: "g++q7Fa3R5",
    description: "Button label while a job retry is in progress",
  },
  retryJob: {
    defaultMessage: "Retry job",
    id: "FMwo8I+LLV",
    description: "Button label to retry a failed or cancelled job",
  },
  retryLanguages: {
    defaultMessage: "Retry {count, plural, one {# language} other {# languages}}",
    id: "hBCLp+nJk6",
    description: "Button that retries only the languages a finished job could not translate",
  },
  markAsFailed: {
    defaultMessage: "Mark as failed",
    id: "dveuxEzy1E",
    description: "Button label to open the mark-as-failed confirmation dialog",
  },
  undoTranslations: {
    defaultMessage: "Undo translations…",
    id: "LPHd3h2snv",
    description:
      "Menu item on a finished job that opens a dialog to undo the translations it saved",
  },
  openEditor: {
    defaultMessage: "Open editor",
    id: "JF7tNHJmug",
    description: "Button label to open the job Content Editor",
  },
  claimTask: {
    defaultMessage: "Claim",
    id: "vkzDlc2iQN",
    description: "Button on a job given to a group: take the job, so the reader does it",
  },
  releaseTask: {
    defaultMessage: "Give back",
    id: "2DXUgvloRm",
    description:
      "Button on a job the reader claimed: give it back so someone else in the group can claim it",
  },
  moreActions: {
    defaultMessage: "More job actions",
    id: "wPuTE+Xvt4",
    description: "Accessible label for the job detail overflow menu with cancel and mark as failed",
  },
});
