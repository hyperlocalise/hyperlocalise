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
  cancelChainedJobDescription: {
    defaultMessage:
      "{count, plural, one {# task comes} other {# tasks come}} after this one. If you cancel only this step, they keep waiting and do not open. Cancel the later steps too if the work is no longer needed.",
    id: "BcElB2WG1X",
    description:
      "Description in the cancel dialog of a job that other tasks wait for, explaining the two choices",
  },
  skipThisStep: {
    defaultMessage: "Cancel only this step",
    id: "UIZFBNIdt6",
    description:
      "Button in the cancel dialog that cancels only this job; the tasks after it keep waiting",
  },
  cancelWithLaterSteps: {
    defaultMessage: "Cancel this and later steps",
    id: "3xK4NyNLjG",
    description:
      "Button in the cancel dialog that cancels this job and every unfinished task after it",
  },
  cancelledWithLaterSteps: {
    defaultMessage: "Job cancelled, with {count, plural, one {# later task} other {# later tasks}}",
    id: "nCVc1+288U",
    description: "Toast after cancelling a job and the tasks that came after it",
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
      "The task moves to done. Unfinished strings stay as they are, and later edits no longer count towards this task until a manager reopens it.",
    id: "pZyVJpHvta",
    description: "Body of the confirmation dialog for marking a task for people done",
  },
  markTaskDoneOpenQueries: {
    defaultMessage:
      "{count, plural, one {# query is still open on this task's languages. Answer it first, or mark the task done anyway.} other {# queries are still open on this task's languages. Answer them first, or mark the task done anyway.}}",
    id: "RDRyzJUSs9",
    description: "Mark task done dialog body when open queries remain on the task's languages",
  },
  markTaskDoneUntranslated: {
    defaultMessage:
      "{count, plural, one {# string of this task is not translated yet. Translate it before marking the task done.} other {# strings of this task are not translated yet. Translate them before marking the task done.}}",
    id: "grz6L1v1Sb",
    description:
      "Mark task done dialog body when some of the task's strings have no translation in one of its languages",
  },
  markTaskDoneUntranslatedManager: {
    defaultMessage:
      "{count, plural, one {# string of this task is not translated yet. You can still complete the task, and the activity log will record it.} other {# strings of this task are not translated yet. You can still complete the task, and the activity log will record them.}}",
    id: "aW+lLzlDy0",
    description:
      "Mark task done dialog body for a reviewer or manager when some of the task's strings have no translation",
  },
  showUntranslatedStrings: {
    defaultMessage: "Show untranslated strings",
    id: "m/CkDFzxZr",
    description:
      "Link in the Mark task done dialog that opens the editor filtered to the task's untranslated strings",
  },
  completeTaskAnyway: {
    defaultMessage: "Complete anyway",
    id: "6Fkq5nyQ7b",
    description:
      "Confirm button that lets a reviewer or manager finish a task although some of its strings are not translated",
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
  reopeningTask: {
    defaultMessage: "Reopening…",
    id: "dSQdDecJ9K",
    description: "Confirm button label while reopening a task",
  },
  taskReopened: {
    defaultMessage: "Task reopened",
    id: "Ip++sRXEBz",
    description: "Success toast after reopening a task that was marked done",
  },
  taskReopenedWithLaterSteps: {
    defaultMessage:
      "{count, plural, one {Task reopened. The step after it waits until it is done again.} other {Task reopened. The # steps after it wait until it is done again.}}",
    id: "WsTvZUT5m4",
    description:
      "Success toast after reopening a task whose next steps had already opened and now wait again",
  },
  laterStepFinished: {
    defaultMessage:
      "A step after this task is already finished or cancelled, so the task can't be reopened.",
    id: "1wCycbEDXe",
    description:
      "Error toast when reopening a task whose next step was already finished or cancelled",
  },
  failedToReopenTask: {
    defaultMessage: "Failed to reopen the task",
    id: "al8VmXgwmx",
    description: "Fallback error toast when reopening a task fails",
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
    defaultMessage: "Task claimed. It is yours now",
    id: "6KPZRIj5Mb",
    description: "Toast after the reader claims a task",
  },
  taskReleased: {
    defaultMessage: "Task given back. Everyone who can claim it was told",
    id: "h86SY1tHlA",
    description: "Toast after the reader gives a claimed task back to its group",
  },
  taskAlreadyClaimed: {
    defaultMessage: "Someone else claimed this task first",
    id: "lANofo/cc1",
    description: "Error when the reader tries to claim a task another person just claimed",
  },
  failedToClaimTask: {
    defaultMessage: "Could not claim this task",
    id: "NETXaHpniR",
    description: "Error when claiming a task fails",
  },
  failedToReleaseTask: {
    defaultMessage: "Could not give this task back",
    id: "gjU8EbS6KG",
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
