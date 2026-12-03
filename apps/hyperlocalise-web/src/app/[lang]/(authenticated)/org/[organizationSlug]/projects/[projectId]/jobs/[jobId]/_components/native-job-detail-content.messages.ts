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
    defaultMessage: "Failed to load job ({status})",
    id: "VCIZRHU93Q",
    description: "Error when the native job detail request fails",
  },
  failedToUpdateJob: {
    defaultMessage: "Failed to update job",
    id: "pF/btP7bSZ",
    description: "Error when a native job title, description, or owner update fails",
  },
  jobWrongProject: {
    defaultMessage: "Job does not belong to this project",
    id: "w1oESvG6DH",
    description: "Error when a loaded job belongs to a different project",
  },
  failedToRetryJob: {
    defaultMessage: "Failed to retry job",
    id: "ucza3Qc9pI",
    description: "Toast and error fallback when retrying a job fails",
  },
  jobQueuedForRetry: {
    defaultMessage: "Job queued for retry",
    id: "0Qa7RnRI7o",
    description: "Success toast after queuing a job retry",
  },
  failedToMarkJobFailed: {
    defaultMessage: "Failed to mark job as failed",
    id: "sQRAmiZqfA",
    description: "Toast and error fallback when marking a job failed fails",
  },
  jobMarkedAsFailed: {
    defaultMessage: "Job marked as failed",
    id: "WjVOOBdiGx",
    description: "Success toast after marking a job as failed",
  },
  failedToCancelJob: {
    defaultMessage: "Failed to cancel job",
    id: "fOd0uv4R/b",
    description: "Toast and error fallback when cancelling a job fails",
  },
  jobCancelled: {
    defaultMessage: "Job cancelled",
    id: "Bb2DHr7bXd",
    description: "Success toast after cancelling a job",
  },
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
  cancelJob: {
    defaultMessage: "Cancel job",
    id: "ls6eXbtmYv",
    description: "Button label to open the cancel job confirmation dialog",
  },
  markAsFailed: {
    defaultMessage: "Mark as failed",
    id: "dveuxEzy1E",
    description: "Button label to open the mark-as-failed confirmation dialog",
  },
  openEditor: {
    defaultMessage: "Open Editor",
    id: "znlespRIYt",
    description: "Button label to open the job Content Editor",
  },
  markFailedTitle: {
    defaultMessage: "Mark job as failed?",
    id: "hy+niFk4Hc",
    description: "Title of the mark-as-failed confirmation dialog",
  },
  markFailedDescription: {
    defaultMessage:
      "This will stop the job from appearing queued or running and prevent the current workflow run from updating it later.",
    id: "vEvX8KwGFa",
    description: "Description in the mark-as-failed confirmation dialog",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "djWAPr32N4",
    description: "Dismiss button in the mark-as-failed confirmation dialog",
  },
  marking: {
    defaultMessage: "Marking…",
    id: "r90dkDmgjO",
    description: "Confirm button label while marking a job as failed",
  },
  markFailedConfirm: {
    defaultMessage: "Mark failed",
    id: "kiUN7wuEU1",
    description: "Confirm button to mark a job as failed",
  },
  cancelJobTitle: {
    defaultMessage: "Cancel this job?",
    id: "y4bTNRxrtq",
    description: "Title of the cancel job confirmation dialog",
  },
  cancelJobDescription: {
    defaultMessage:
      "The job will move to cancelled and stop running. You can create a new job if you need the work again.",
    id: "cZBJLZRh+f",
    description: "Description in the cancel job confirmation dialog",
  },
  keepJob: {
    defaultMessage: "Keep job",
    id: "+sh3FsSzlz",
    description: "Dismiss button in the cancel job confirmation dialog",
  },
  cancelling: {
    defaultMessage: "Cancelling…",
    id: "h1D+z3ez58",
    description: "Confirm button label while cancelling a job",
  },
  markTaskDone: {
    defaultMessage: "Mark done",
    id: "pMZzEwjsIu",
    description: "Button that marks a proofread task for people as done",
  },
  markTaskDoneTitle: {
    defaultMessage: "Mark this task done?",
    id: "+7oMmGxk5W",
    description: "Title of the confirmation dialog for marking a task for people done",
  },
  markTaskDoneDescription: {
    defaultMessage:
      "The task moves to done and can't be reopened. Unfinished strings stay as they are, and later edits no longer count towards this task.",
    id: "OgcxgmUfpQ",
    description: "Body of the confirmation dialog for marking a task for people done",
  },
  markTaskDoneOpenQueries: {
    defaultMessage:
      "{count, plural, one {# query is still open on this task's languages. Answer it first, or mark the task done anyway.} other {# queries are still open on this task's languages. Answer them first, or mark the task done anyway.}}",
    id: "RDRyzJUSs9",
    description: "Mark task done dialog body when open queries remain on the task's languages",
  },
  markTaskDoneAnyway: {
    defaultMessage: "Mark done anyway",
    id: "c5YeTx9J7G",
    description: "Confirm button that finishes a task although queries are still open",
  },
  keepTaskOpen: {
    defaultMessage: "Keep open",
    id: "sTc8os2V6k",
    description: "Dismiss button in the mark task done confirmation dialog",
  },
  markingTaskDone: {
    defaultMessage: "Marking done…",
    id: "pBSmD5j3RM",
    description: "Confirm button label while marking a task done",
  },
  taskMarkedDone: {
    defaultMessage: "Task marked done",
    id: "K3x5cISuVg",
    description: "Success toast after marking a task for people done",
  },
  failedToMarkTaskDone: {
    defaultMessage: "Failed to mark the task done",
    id: "wclN4/dKYj",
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
  moreActions: {
    defaultMessage: "More job actions",
    id: "wPuTE+Xvt4",
    description: "Accessible label for the job detail overflow menu with cancel and mark as failed",
  },
});
