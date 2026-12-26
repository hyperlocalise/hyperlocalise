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

export const providerLiveJobDetailContentMessages = defineMessages({
  failedToLoadProviderJob: {
    defaultMessage: "Couldn't load the provider job ({status})",
    id: "cvXlbbPpLO",
    description: "Error when the live TMS provider job request fails",
  },
  failedToDeleteJobFallback: {
    defaultMessage: "Couldn't delete the job",
    id: "z1qDFPqJFy",
    description: "In the question before deleting a Crowdin task, when it fails",
  },
  crowdinTaskDeleted: {
    defaultMessage: "Crowdin task deleted",
    id: "f697pDeGl6",
    description: "Success toast after deleting a Crowdin task",
  },
  deleteCrowdinTaskTitle: {
    defaultMessage: "Delete Crowdin task?",
    id: "tCoNRn2dnG",
    description: "Title of the delete Crowdin task confirmation dialog",
  },
  deleteNamedCrowdinTaskTitle: {
    defaultMessage: "Delete {name}?",
    id: "tcWQJf0Fpg",
    description: "Title of the question before deleting a Crowdin task, with the task's name",
  },
  deleteCrowdinTaskDescription: {
    defaultMessage: "It's deleted in Crowdin too, for everyone who works on it there.",
    id: "g1PRzb7v1K",
    description: "Description in the delete Crowdin task confirmation dialog",
  },
  deleteTask: {
    defaultMessage: "Delete task",
    id: "vrYsk4CDa0",
    description: "Confirm button to delete a Crowdin task",
  },
});
