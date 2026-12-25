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
  markFailedConfirm: {
    defaultMessage: "Mark failed",
    id: "kiUN7wuEU1",
    description: "Confirm button to mark a job as failed",
  },
  cancelledWithLaterSteps: {
    defaultMessage: "Job cancelled, with {count, plural, one {# later task} other {# later tasks}}",
    id: "RFntD5qvHr",
    description:
      "Shown for two seconds under the page's buttons, after cancelling a job and the tasks that came after it",
  },
  reopenTask: {
    defaultMessage: "Reopen",
    id: "DDOtrbYfum",
    description: "Button on a done task's page that puts the task back to open for its assignee",
  },
  reopenTaskTitle: {
    defaultMessage: "Reopen this task?",
    id: "hxu6oqyRrb",
    description:
      "Title of the confirmation dialog for reopening a task for people that was marked done",
  },
  reopenTaskDescription: {
    defaultMessage:
      "The task opens again for its assignee, who can edit its strings and mark it done again. A step after it that already opened waits until then.",
    id: "ToxVyT1iUg",
    description:
      "Body of the confirmation dialog for reopening a task for people that was marked done",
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
  claimTask: {
    defaultMessage: "Claim",
    id: "x19Jhe2BnQ",
    description: "Button on a task given to a group: take the task, so the reader does it",
  },
  releaseTask: {
    defaultMessage: "Give back",
    id: "NhExfsdhtA",
    description:
      "Button on a task the reader claimed: give it back so someone else in the group can claim it",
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
  taskAudienceLabel: {
    defaultMessage: "Who does it",
    id: "vNP3a2dpzR",
    description: "Label for the people and teams a task is for: who can claim it or be given it",
  },
  taskAudienceEntryWithRoles: {
    defaultMessage: "{name} ({roles})",
    id: "GTpdAocUMJ",
    description:
      "A person or team who can claim a task, narrowed to some workspace roles, for example 'French team (reviewer)'",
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
  taskAudienceOnePerson: {
    defaultMessage: "One person",
    id: "Zp11b8dPVq",
    description: "Value of the task's Who does it property when the task goes to one person",
  },
  editTaskAudience: {
    defaultMessage: "Change",
    id: "s3r0xIdTHw",
    description: "Button on a task's page that opens the dialog to change who does the task",
  },
});
