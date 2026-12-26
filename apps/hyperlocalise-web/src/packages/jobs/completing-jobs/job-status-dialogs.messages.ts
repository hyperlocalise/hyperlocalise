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
    id: "kDdNfxgqqW",
    description:
      "Confirm button that lets a reviewer or manager finish a job although some of its strings are not translated",
  },
  keepJob: {
    defaultMessage: "Keep job",
    id: "+sh3FsSzlz",
    description: "Dismiss button in the cancel job confirmation dialog",
  },
  keepTaskOpen: {
    defaultMessage: "Keep open",
    id: "q64Zh7kvez",
    description: "Dismiss button in the mark job done confirmation dialog",
  },
  markTaskDone: {
    defaultMessage: "Mark done",
    id: "JDWQ5Z7t1w",
    description: "Button that marks a proofread job for people as done",
  },
  markTaskDoneAnyway: {
    defaultMessage: "Mark done anyway",
    id: "QqRa1d8oxN",
    description: "Confirm button that finishes a job although queries are still open",
  },
  markTaskDoneDescription: {
    defaultMessage:
      "The job moves to done. Unfinished strings stay as they are, and later edits no longer count towards this job until a manager reopens it.",
    id: "arK9sv/JPo",
    description: "Body of the confirmation dialog for marking a job for people done",
  },
  markTaskDoneOpenQueries: {
    defaultMessage:
      "{count, plural, one {# query is still open on this job's languages. Answer it first, or mark the job done anyway.} other {# queries are still open on this job's languages. Answer them first, or mark the job done anyway.}}",
    id: "DNfYLMq+5l",
    description: "Mark job done dialog body when open queries remain on the job's languages",
  },
  markTaskDoneTitle: {
    defaultMessage: "Mark this job done?",
    id: "anBcr9mUoj",
    description: "Title of the confirmation dialog for marking a job for people done",
  },
  markTaskDoneUntranslated: {
    defaultMessage:
      "{count, plural, one {# string of this job is not translated yet. Translate it before marking the job done.} other {# strings of this job are not translated yet. Translate them before marking the job done.}}",
    id: "WVdlqCueJv",
    description:
      "Mark job done dialog body when some of the job's strings have no translation in one of its languages",
  },
  markTaskDoneUntranslatedManager: {
    defaultMessage:
      "{count, plural, one {# string of this job is not translated yet. You can still complete the job, and the activity log will record it.} other {# strings of this job are not translated yet. You can still complete the job, and the activity log will record them.}}",
    id: "672t+L6ljy",
    description:
      "Mark job done dialog body for a reviewer or manager when some of the job's strings have no translation",
  },
  showUntranslatedStrings: {
    defaultMessage: "Show untranslated strings",
    id: "m00niaA3f1",
    description:
      "Link in the Mark job done dialog that opens the editor filtered to the job's untranslated strings",
  },
  becomes: {
    defaultMessage: "becomes",
    id: "/IuM3qzJUa",
    description:
      "Read out between the status a job has now and the one it gets, such as In progress becomes Done",
  },
  staysOpen: {
    defaultMessage: "The job stays open for now.",
    id: "v/u0aYAHo+",
    description:
      "Body of the dialog for marking a job done, when some strings are not translated and the reader may not finish it anyway",
  },
  cancelAll: {
    defaultMessage: "Cancel all",
    id: "o8sVY2Unqk",
    description: "Button that cancels a job and every unfinished job that comes after it",
  },
  cancelLater: {
    defaultMessage:
      "{count, plural, one {Also cancel the # job that comes after it} other {Also cancel the # jobs that come after it}}",
    id: "+rd1KvOk5I",
    description: "Checkbox in the dialog that cancels a job which other jobs wait for",
  },
  laterWait: {
    defaultMessage:
      "{count, plural, one {It keeps waiting and doesn't open.} other {They keep waiting and don't open.}}",
    id: "9eO349/VlT",
    description:
      "Under the checkbox for the jobs after a job, while it is not ticked: what happens to them",
  },
  laterCancelled: {
    defaultMessage:
      "{count, plural, one {Leave this unticked if it is still needed.} other {Leave this unticked if they are still needed.}}",
    id: "8eEsRosB1T",
    description:
      "Under the checkbox for the jobs after a job, while it is ticked: when to leave them",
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
    id: "zaY0toJF0n",
    description: "Button on a done job's page that puts the job back to open for its assignee",
  },
  reopenTaskTitle: {
    defaultMessage: "Reopen this job?",
    id: "aEZn4F+obD",
    description:
      "Title of the confirmation dialog for reopening a job for people that was marked done",
  },
  reopenTaskDescription: {
    defaultMessage:
      "The job opens again for its assignee, who can edit its strings and mark it done again. A step after it that already opened waits until then.",
    id: "2NOw1arPKA",
    description:
      "Body of the confirmation dialog for reopening a job for people that was marked done",
  },
});
