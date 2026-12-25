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
import type { MessageDescriptor } from "react-intl";
import { defineMessages } from "react-intl";

import type { JobStatus } from "./job-status";

export const jobStatusMessages = defineMessages({
  statusQueued: {
    defaultMessage: "Queued",
    id: "XuiVUmGIu9",
    description: "Job status label for queued jobs",
  },
  statusRunning: {
    defaultMessage: "Running",
    id: "WzUqM2nTU8",
    description: "Job status label for running jobs",
  },
  statusSucceeded: {
    defaultMessage: "Succeeded",
    id: "FcadZC4Ojx",
    description: "Job status label for succeeded jobs",
  },
  statusFailed: {
    defaultMessage: "Failed",
    id: "6v642AIPEK",
    description: "Job status label for failed jobs",
  },
  statusWaitingForReview: {
    defaultMessage: "Waiting for review",
    id: "iGnaQ/kXrJ",
    description: "Job status label for jobs waiting for review",
  },
  statusCancelled: {
    defaultMessage: "Cancelled",
    id: "7AiYKudhqp",
    description: "Job status label for cancelled jobs",
  },
  statusTaskWaiting: {
    defaultMessage: "Waiting",
    id: "L4rp8G7dxc",
    description:
      "Status of a translate, post-edit or proofread task for a person that waits for the step before it",
  },
  statusTaskOpen: {
    defaultMessage: "Open",
    id: "GDTi0Zg8OS",
    description:
      "Status of a translate, post-edit or proofread task for a person that is ready and that nobody holds yet",
  },
  statusTaskToDo: {
    defaultMessage: "To do",
    id: "dxVk8kpdTj",
    description:
      "Status of a translate, post-edit or proofread task for a person that is ready and given to someone",
  },
  statusTaskDone: {
    defaultMessage: "Done",
    id: "poV20LgDTX",
    description:
      "Status of a translate, post-edit or proofread task for a person that was marked done",
  },
});

const messageByStatus = {
  queued: jobStatusMessages.statusQueued,
  running: jobStatusMessages.statusRunning,
  succeeded: jobStatusMessages.statusSucceeded,
  failed: jobStatusMessages.statusFailed,
  waiting_for_review: jobStatusMessages.statusWaitingForReview,
  cancelled: jobStatusMessages.statusCancelled,
} as const satisfies Record<JobStatus, MessageDescriptor>;

export function getJobStatusMessage(status: JobStatus): MessageDescriptor {
  return messageByStatus[status];
}
