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

export const jobsBulkActionBarMessages = defineMessages({
  cancelLaterSteps: {
    defaultMessage: "Also cancel the tasks that come after them",
    id: "WgSiP2Wz8n",
    description:
      "Checkbox in the bulk cancel dialog: cancel every unfinished task that waits for a ticked job, instead of leaving it waiting",
  },
  toolbarAria: {
    defaultMessage: "Actions for selected jobs",
    id: "9HDq11xOdC",
    description: "Accessible label for the toolbar shown while jobs are selected in the jobs list",
  },
  selectedCount: {
    defaultMessage: "{count, plural, one {# job selected} other {# jobs selected}}",
    id: "tsD6ymDY+P",
    description: "How many jobs are selected in the jobs list",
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
  membersLoadFailed: {
    defaultMessage: "Couldn't load members",
    id: "+oksY2C8qt",
    description: "Error when the bulk assign menu cannot load workspace members",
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
  clearSelection: {
    defaultMessage: "Clear selection",
    id: "tvgO5kw/MP",
    description: "Accessible label for the button that unselects every job",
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
      "Deleted jobs can't be restored. Translations already saved stay in the project. Running jobs and jobs from a connected TMS are skipped.",
    id: "oAX6XY3avr",
    description: "Explains what deleting the selected jobs does and which are skipped",
  },
  keepJobs: {
    defaultMessage: "Keep jobs",
    id: "r45xK5+EMb",
    description: "Closes the bulk cancel or delete confirmation without changing anything",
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
  updatedToast: {
    defaultMessage: "{count, plural, one {# job updated} other {# jobs updated}}",
    id: "GctUQc8Q5V",
    description: "Toast after a bulk assign or due date change",
  },
  cancelledToast: {
    defaultMessage: "{count, plural, one {# job cancelled} other {# jobs cancelled}}",
    id: "cCA+HcNKzl",
    description: "Toast after cancelling selected jobs",
  },
  deletedToast: {
    defaultMessage: "{count, plural, one {# job deleted} other {# jobs deleted}}",
    id: "cN91bLLr5O",
    description: "Toast after deleting selected jobs",
  },
  cancelledWithLaterToast: {
    defaultMessage:
      "{count, plural, one {# job cancelled, counting the later tasks} other {# jobs cancelled, counting the later tasks}}",
    id: "KNbyH1Ea55",
    description:
      "Toast after cancelling selected jobs together with the later tasks the cancel also cancelled; the count includes those tasks",
  },
  notFoundSkippedToast: {
    defaultMessage:
      "{count, plural, one {# job wasn't found. It may have been deleted} other {# jobs weren't found. They may have been deleted}}",
    id: "xI+7C5yyyt",
    description:
      "Warning after a bulk action when some selected jobs no longer exist or are out of reach",
  },
  ownerSkippedToast: {
    defaultMessage:
      "{count, plural, one {# job can't be given to this person and is still selected} other {# jobs can't be given to this person and are still selected}}",
    id: "fK9ghpgd1x",
    description:
      "Warning after a bulk assign when the chosen member cannot hold some of the selected jobs",
  },
  tmsSkippedToast: {
    defaultMessage:
      "{count, plural, one {# job is from a connected TMS and is still selected} other {# jobs are from a connected TMS and are still selected}}",
    id: "umkzRN5g9C",
    description: "Warning after a bulk change when some selected jobs come from a connected TMS",
  },
  updateSkippedToast: {
    defaultMessage:
      "{count, plural, one {# job couldn't take this change and is still selected} other {# jobs couldn't take this change and are still selected}}",
    id: "VCQH9APoU5",
    description:
      "Warning after a bulk assign or due date change when some jobs could not be changed",
  },
  cancelSkippedToast: {
    defaultMessage:
      "{count, plural, one {# job was already finished and is still selected} other {# jobs were already finished and are still selected}}",
    id: "izLEWYdYz4",
    description: "Warning after a bulk cancel when some selected jobs were not open",
  },
  deleteSkippedToast: {
    defaultMessage:
      "{count, plural, one {# job is running or from a connected TMS and is still selected} other {# jobs are running or from a connected TMS and are still selected}}",
    id: "4UcveL+/Ux",
    description: "Warning after a bulk delete when some selected jobs could not be deleted",
  },
  stoppedToast: {
    defaultMessage:
      "{count, plural, one {Stopped. # job was changed. The rest are still selected.} other {Stopped. # jobs were changed. The rest are still selected.}}",
    id: "XGJmaQCv8v",
    description: "Toast after the person stops a bulk change to jobs part way",
  },
  actionFailed: {
    defaultMessage: "Couldn't update the selected jobs",
    id: "SC87TwYlVI",
    description: "Error when a bulk action on jobs fails",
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
