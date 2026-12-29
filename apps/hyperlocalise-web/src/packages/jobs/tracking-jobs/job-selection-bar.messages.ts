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

export const jobSelectionBarMessages = defineMessages({
  cancelLaterSteps: {
    defaultMessage: "Also cancel the jobs that come after them",
    id: "kKyB8Lpt8H",
    description:
      "Checkbox in the bulk cancel dialog: cancel every unfinished job that waits for a ticked job, instead of leaving it waiting",
  },
  urgent: {
    defaultMessage: "Urgent",
    id: "GUb08MfwgL",
    description: "Button that opens the menu to mark every selected job as urgent or not",
  },
  markUrgent: {
    defaultMessage: "Mark as urgent",
    id: "OOlD0pudLS",
    description: "Menu item that marks every selected job as urgent",
  },
  markNotUrgent: {
    defaultMessage: "Not urgent",
    id: "qK0BUVyt0E",
    description: "Menu item that takes the urgent mark off every selected job",
  },
  assign: {
    defaultMessage: "Assign",
    id: "kHNm6fsfQl",
    description: "Button that opens the member list to assign every selected job to one person",
  },
  searchMembers: {
    defaultMessage: "Search members…",
    id: "e+vqD0gRjI",
    description: "Placeholder for the member search in the bulk assign menu",
  },
  membersGroup: {
    defaultMessage: "Members",
    id: "OS382TzzQJ",
    description: "Heading over workspace members in the bulk assign menu",
  },
  membersLoading: {
    defaultMessage: "Loading members…",
    id: "prQmcF7eB1",
    description: "Shown while the bulk assign menu loads workspace members",
  },
  membersEmpty: {
    defaultMessage: "No members found",
    id: "kFnh9PYZHp",
    description: "Shown when no workspace member matches the bulk assign search",
  },
  unassign: {
    defaultMessage: "Unassign",
    id: "2/Q1l3nTPB",
    description: "Bulk assign menu item that removes the assignee from every selected job",
  },
  dueDate: {
    defaultMessage: "Due date",
    id: "HaA1/spYmi",
    description: "Button that opens the picker to set one due date on every selected job",
  },
  dueDateInputAria: {
    defaultMessage: "Due date for selected jobs",
    id: "2neBHEY1t9",
    description: "Accessible label for the date input in the bulk due date picker",
  },
  dueDateTitle: {
    defaultMessage: "{count, plural, one {Due date} other {Due date of # jobs}}",
    id: "ydUBBipFn6",
    description: "Title of the dialog that sets when one or several jobs are due",
  },
  dueDateDescription: {
    defaultMessage: "The work is due by the end of the day you choose.",
    id: "2WPEc4mZr3",
    description: "Read out by screen readers in the dialog that sets when jobs are due",
  },
  applyDueDate: {
    defaultMessage: "Set due date",
    id: "Bhlhv8ybHD",
    description: "Applies the picked due date to every selected job",
  },
  clearDueDate: {
    defaultMessage: "Clear due date",
    id: "yQ7gALgbJe",
    description: "Removes the due date from every selected job",
  },
  dismissFailures: {
    defaultMessage: "Dismiss failures",
    id: "gh7OUlEO53",
    description:
      "Button that takes the failed jobs among the selected ones off Needs your attention for everyone. The jobs stay.",
  },
  cancelJobs: {
    defaultMessage: "Cancel jobs",
    id: "AWYMYtCbwV",
    description: "Button that cancels every selected job, after a confirmation",
  },
  deleteJobs: {
    defaultMessage: "Delete",
    id: "O8zrLVzq23",
    description: "Button that deletes every selected job, after a confirmation",
  },
  cancelTitle: {
    defaultMessage: "{count, plural, one {Cancel # job?} other {Cancel # jobs?}}",
    id: "QnjLBwcjAg",
    description: "Title of the confirmation before cancelling the selected jobs",
  },
  cancelDescription: {
    defaultMessage:
      "Open jobs stop and their unfinished work is left as it is. Jobs that are already finished stay as they are.",
    id: "vgGY1lui1V",
    description: "Explains what cancelling the selected jobs does",
  },
  deleteTitle: {
    defaultMessage: "{count, plural, one {Delete # job?} other {Delete # jobs?}}",
    id: "DzsEZtXGJO",
    description: "Title of the confirmation before deleting the selected jobs",
  },
  deleteDescription: {
    defaultMessage:
      "Their history goes with them, and so do the reference files that no other step uses. Translations already saved stay in the project.",
    id: "qcu5XiY5zC",
    description: "Explains what deleting the selected jobs does and which are skipped",
  },
  deleteList: {
    defaultMessage:
      "{count, plural, =0 {None of the selected jobs can be deleted now} one {This job is deleted} other {These jobs are deleted}}",
    id: "k/foknXJSZ",
    description: "Above the names of the selected jobs, in the question before deleting them",
  },
  deleteStaying: {
    defaultMessage:
      "{count, plural, one {# job stays, because it's running or from a connected TMS.} other {# jobs stay, because they're running or from a connected TMS.}}",
    id: "1WyJpJA3Fd",
    description:
      "Under the names of the jobs to delete: how many selected jobs are left as they are",
  },
  keepJobs: {
    defaultMessage: "Keep jobs",
    id: "E0sTvueqFT",
    description: "Closes the bulk cancel confirmation without changing anything",
  },
  confirmCancel: {
    defaultMessage: "{count, plural, one {Cancel # job} other {Cancel # jobs}}",
    id: "uNErakNpuD",
    description: "Confirms cancelling the selected jobs",
  },
  confirmDelete: {
    defaultMessage: "{count, plural, one {Delete # job} other {Delete # jobs}}",
    id: "lh2h7mAqSw",
    description: "Confirms deleting the selected jobs",
  },
  updatingProgress: {
    defaultMessage: "{count, plural, one {Updating # job} other {Updating # jobs}}",
    id: "i6zUYw6W2f",
    description: "Shown in the bulk action bar while an assign or due date change is saved",
  },
  cancellingProgress: {
    defaultMessage: "{count, plural, one {Cancelling # job} other {Cancelling # jobs}}",
    id: "ywYMlQE2fV",
    description: "Shown in the bulk cancel dialog while the selected jobs are cancelled",
  },
  deletingProgress: {
    defaultMessage: "{count, plural, one {Deleting # job} other {Deleting # jobs}}",
    id: "aF3JEFLCoL",
    description: "Shown in the bulk delete dialog while the selected jobs are deleted",
  },
});
