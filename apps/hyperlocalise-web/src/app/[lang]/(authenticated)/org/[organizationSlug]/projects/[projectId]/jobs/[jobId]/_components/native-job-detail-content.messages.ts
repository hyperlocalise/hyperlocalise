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
    defaultMessage: "Job cancelled, with {count, plural, one {# later job} other {# later jobs}}",
    id: "FfgZ4gPLjO",
    description:
      "Shown for two seconds under the page's buttons, after cancelling a job and the jobs that came after it",
  },
  taskReopened: {
    defaultMessage: "Job reopened",
    id: "GTTy5TryQx",
    description:
      "Shown for two seconds under the page's buttons, after reopening a job that was marked done",
  },
  taskReopenedWithLaterSteps: {
    defaultMessage:
      "{count, plural, one {Job reopened, # later job waits} other {Job reopened, # later jobs wait}}",
    id: "iOndm8Ts6p",
    description:
      "Shown for two seconds under the page's buttons, after reopening a job whose next steps had already opened and now wait again",
  },
  laterStepFinished: {
    defaultMessage:
      "A step after this job is already finished or cancelled, so the job can't be reopened.",
    id: "UJd33EAs2A",
    description:
      "Error toast when reopening a job whose next step was already finished or cancelled",
  },
  failedToReopenTask: {
    defaultMessage: "Couldn't reopen the job",
    id: "Zb8F40oW0y",
    description: "Fallback error toast when reopening a job fails",
  },
  taskMarkedDone: {
    defaultMessage: "Job marked done",
    id: "Y51dpv15gx",
    description:
      "Shown for two seconds under the page's buttons, after marking a job for people done",
  },
  failedToMarkTaskDone: {
    defaultMessage: "Couldn't mark the job done",
    id: "R+67GmS3EE",
    description: "Toast and error fallback when marking a job done fails",
  },
  taskAlreadyClosed: {
    defaultMessage: "This job was already finished or cancelled.",
    id: "SJMIcT1CCG",
    description: "Error toast when marking a job done after someone else finished or cancelled it",
  },
  taskQaMustFix: {
    defaultMessage:
      "{count, plural, one {# QA finding must be fixed} other {# QA findings must be fixed}} before this job can be marked done. Fix the translations, or ask a manager to ignore the findings.",
    id: "yyGRQz41DM",
    description:
      "Error toast when marking a job done while findings from must-fix QA checks are still open on its file",
  },
  taskClaimed: {
    defaultMessage: "Job claimed",
    id: "1F+ITEMO15",
    description: "Shown for two seconds under the page's buttons, after the reader claims a job",
  },
  taskReleased: {
    defaultMessage: "Job given back",
    id: "/CfG8MMCxa",
    description:
      "Shown for two seconds under the page's buttons, after the reader gives a claimed job back to its group",
  },
  taskAlreadyClaimed: {
    defaultMessage: "Someone else claimed this job first",
    id: "Ud62BhN0NI",
    description: "Error when the reader tries to claim a job another person just claimed",
  },
  failedToClaimTask: {
    defaultMessage: "Couldn't claim this job",
    id: "E8RQYn6IMA",
    description: "Error when claiming a job fails",
  },
  failedToReleaseTask: {
    defaultMessage: "Couldn't give this job back",
    id: "EU3qWSZzqy",
    description: "Error when giving a claimed job back fails",
  },
  taskUnclaimed: {
    defaultMessage: "Nobody yet",
    id: "AKYgQnlC9B",
    description: "Assignee shown on a job given to a group when nobody has claimed it",
  },
  taskOwnerIsYou: {
    defaultMessage: "You",
    id: "awbUUCWziq",
    description:
      "Assignee shown on a job's page to the person who owns the job, when they see the page only because they own it",
  },
  taskNoLongerYours: {
    defaultMessage: "This job is finished or was given to someone else.",
    id: "rKH96zCvhH",
    description:
      "Notice when someone who reached a job only because they own it opens it after it was finished, cancelled or reassigned",
  },
  taskNotAssignedToYou: {
    defaultMessage: "You can only mark done a job assigned to you.",
    id: "B4bRmk+t52",
    description:
      "Error toast when someone without review rights marks done a job not assigned to them",
  },
});
