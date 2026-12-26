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

export const nativeJobDetailContentMessages = defineMessages({
  failedToLoadJob: {
    defaultMessage: "Couldn't load the job ({status})",
    id: "ArfN+rWmow",
    description: "Error when the native job detail request fails",
  },
  jobWrongProject: {
    defaultMessage: "Job does not belong to this project",
    id: "w1oESvG6DH",
    description: "Error when a loaded job belongs to a different project",
  },
  failedToRetryJob: {
    defaultMessage: "Couldn't retry the job",
    id: "Syhk5k5HMB",
    description: "Toast and error fallback when retrying a job fails",
  },
  jobQueuedForRetry: {
    defaultMessage: "Job queued for retry",
    id: "3TEUeysSDq",
    description: "Shown for two seconds under the page's buttons, after queuing a job retry",
  },
  failedToMarkJobFailed: {
    defaultMessage: "Couldn't mark the job as failed",
    id: "i/RV3r+U32",
    description: "Toast and error fallback when marking a job failed fails",
  },
  jobMarkedAsFailed: {
    defaultMessage: "Job marked as failed",
    id: "Zj8eJSZNIM",
    description: "Shown for two seconds under the page's buttons, after marking a job as failed",
  },
  failedToCancelJob: {
    defaultMessage: "Couldn't cancel the job",
    id: "W9lgDGMOOx",
    description: "Toast and error fallback when cancelling a job fails",
  },
  jobCancelled: {
    defaultMessage: "Job cancelled",
    id: "M3wqQPQgQP",
    description: "Shown for two seconds under the page's buttons, after cancelling a job",
  },
  cancelledWithLaterSteps: {
    defaultMessage: "Job cancelled, with {count, plural, one {# later task} other {# later tasks}}",
    id: "RFntD5qvHr",
    description:
      "Shown for two seconds under the page's buttons, after cancelling a job and the tasks that came after it",
  },
  taskReopened: {
    defaultMessage: "Task reopened",
    id: "QjloklQIJP",
    description:
      "Shown for two seconds under the page's buttons, after reopening a task that was marked done",
  },
  taskReopenedWithLaterSteps: {
    defaultMessage:
      "{count, plural, one {Task reopened, # later task waits} other {Task reopened, # later tasks wait}}",
    id: "Ecpzp1nMIU",
    description:
      "Shown for two seconds under the page's buttons, after reopening a task whose next steps had already opened and now wait again",
  },
  laterStepFinished: {
    defaultMessage:
      "A step after this task is already finished or cancelled, so the task can't be reopened.",
    id: "1wCycbEDXe",
    description:
      "Error toast when reopening a task whose next step was already finished or cancelled",
  },
  failedToReopenTask: {
    defaultMessage: "Couldn't reopen the task",
    id: "+ioycRgVxY",
    description: "Fallback error toast when reopening a task fails",
  },
  taskMarkedDone: {
    defaultMessage: "Task marked done",
    id: "SP9ujGb95V",
    description:
      "Shown for two seconds under the page's buttons, after marking a task for people done",
  },
  failedToMarkTaskDone: {
    defaultMessage: "Couldn't mark the task done",
    id: "kdgTWKWQtx",
    description: "Toast and error fallback when marking a task done fails",
  },
  taskAlreadyClosed: {
    defaultMessage: "This task was already finished or cancelled.",
    id: "xkC+jko3kk",
    description: "Error toast when marking a task done after someone else finished or cancelled it",
  },
  taskQaMustFix: {
    defaultMessage:
      "{count, plural, one {# QA finding must be fixed} other {# QA findings must be fixed}} before this task can be marked done. Fix the translations, or ask a manager to ignore the findings.",
    id: "46vD4tTdbm",
    description:
      "Error toast when marking a task done while findings from must-fix QA checks are still open on its file",
  },
  taskClaimed: {
    defaultMessage: "Task claimed",
    id: "RoPxYu2M3T",
    description: "Shown for two seconds under the page's buttons, after the reader claims a task",
  },
  taskReleased: {
    defaultMessage: "Task given back",
    id: "HO8ZU2hVqZ",
    description:
      "Shown for two seconds under the page's buttons, after the reader gives a claimed task back to its group",
  },
  taskAlreadyClaimed: {
    defaultMessage: "Someone else claimed this task first",
    id: "lANofo/cc1",
    description: "Error when the reader tries to claim a task another person just claimed",
  },
  failedToClaimTask: {
    defaultMessage: "Couldn't claim this task",
    id: "0YjfKkYKwB",
    description: "Error when claiming a task fails",
  },
  failedToReleaseTask: {
    defaultMessage: "Couldn't give this task back",
    id: "2VUXyUYBJR",
    description: "Error when giving a claimed task back fails",
  },
  taskUnclaimed: {
    defaultMessage: "Nobody yet",
    id: "sTKo4Obi5/",
    description: "Assignee shown on a task given to a group when nobody has claimed it",
  },
  taskOwnerIsYou: {
    defaultMessage: "You",
    id: "kD8yTqsdeD",
    description:
      "Assignee shown on a task's page to the person who owns the task, when they see the page only because they own it",
  },
  taskNoLongerYours: {
    defaultMessage: "This task is finished or was given to someone else.",
    id: "3+tuLaI0A+",
    description:
      "Notice when someone who reached a task only because they own it opens it after it was finished, cancelled or reassigned",
  },
  taskNotAssignedToYou: {
    defaultMessage: "You can only mark done a task assigned to you.",
    id: "aTt1oyDiQ4",
    description:
      "Error toast when someone without review rights marks done a task not assigned to them",
  },
});
