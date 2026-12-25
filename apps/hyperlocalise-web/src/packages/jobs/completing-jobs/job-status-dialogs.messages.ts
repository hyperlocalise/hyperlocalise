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

export const jobStatusDialogsMessages = defineMessages({
  cancelJob: {
    defaultMessage: "Cancel job",
    id: "ls6eXbtmYv",
    description: "Button label to open the cancel job confirmation dialog",
  },
  cancelJobDescription: {
    defaultMessage:
      "The job will move to cancelled and stop running. You can create a new job if you need the work again.",
    id: "cZBJLZRh+f",
    description: "Description in the cancel job confirmation dialog",
  },
  cancelJobTitle: {
    defaultMessage: "Cancel this job?",
    id: "y4bTNRxrtq",
    description: "Title of the cancel job confirmation dialog",
  },
  completeTaskAnyway: {
    defaultMessage: "Complete anyway",
    id: "6Fkq5nyQ7b",
    description:
      "Confirm button that lets a reviewer or manager finish a task although some of its strings are not translated",
  },
  keepJob: {
    defaultMessage: "Keep job",
    id: "+sh3FsSzlz",
    description: "Dismiss button in the cancel job confirmation dialog",
  },
  keepTaskOpen: {
    defaultMessage: "Keep open",
    id: "sTc8os2V6k",
    description: "Dismiss button in the mark task done confirmation dialog",
  },
  markTaskDone: {
    defaultMessage: "Mark done",
    id: "pMZzEwjsIu",
    description: "Button that marks a proofread task for people as done",
  },
  markTaskDoneAnyway: {
    defaultMessage: "Mark done anyway",
    id: "c5YeTx9J7G",
    description: "Confirm button that finishes a task although queries are still open",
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
  markTaskDoneTitle: {
    defaultMessage: "Mark this task done?",
    id: "+7oMmGxk5W",
    description: "Title of the confirmation dialog for marking a task for people done",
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
  becomes: {
    defaultMessage: "becomes",
    id: "/IuM3qzJUa",
    description:
      "Read out between the status a job has now and the one it gets, such as In progress becomes Done",
  },
  staysOpen: {
    defaultMessage: "The task stays open for now.",
    id: "LNwxXU/KBH",
    description:
      "Body of the dialog for marking a task done, when some strings are not translated and the reader may not finish it anyway",
  },
  cancelAll: {
    defaultMessage: "Cancel all",
    id: "+2L43/rjR6",
    description: "Button that cancels a job and every unfinished task that comes after it",
  },
  cancelLater: {
    defaultMessage:
      "{count, plural, one {Also cancel the # task that comes after it} other {Also cancel the # tasks that come after it}}",
    id: "J6xxTKmZ2L",
    description: "Checkbox in the dialog that cancels a job which other tasks wait for",
  },
  laterWait: {
    defaultMessage:
      "{count, plural, one {It keeps waiting and doesn't open.} other {They keep waiting and don't open.}}",
    id: "4pFTt/KYxd",
    description:
      "Under the checkbox for the tasks after a job, while it is not ticked: what happens to them",
  },
  laterCancelled: {
    defaultMessage:
      "{count, plural, one {Leave this unticked if it is still needed.} other {Leave this unticked if they are still needed.}}",
    id: "AU8/dlv4lx",
    description:
      "Under the checkbox for the tasks after a job, while it is ticked: when to leave them",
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
  keepStatus: {
    defaultMessage: "Cancel",
    id: "djWAPr32N4",
    description: "Dismiss button in the mark-as-failed confirmation dialog",
  },
  markFailedConfirm: {
    defaultMessage: "Mark failed",
    id: "kiUN7wuEU1",
    description: "Confirm button to mark a job as failed",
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
});
