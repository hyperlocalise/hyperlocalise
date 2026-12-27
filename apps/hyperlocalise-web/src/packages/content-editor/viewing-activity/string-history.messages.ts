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

export const stringHistoryMessages = defineMessages({
  added: {
    defaultMessage: "{name} added the translation",
    id: "3Op1gYsQGY",
    description:
      "Row in the history of a string. {name} is a person, an API key, the agent or a service",
  },
  edited: {
    defaultMessage: "{name} edited the translation",
    id: "oIIm29XTxx",
    description:
      "Row in the history of a string. {name} is a person, an API key, the agent or a service",
  },
  editedAndApproved: {
    defaultMessage: "{name} edited and approved the translation",
    id: "eJteFfVA0z",
    description:
      "Row in the history of a string. {name} is a person, an API key, the agent or a service",
  },
  imported: {
    defaultMessage: "{name} imported the translation",
    id: "HGBjL9wtTS",
    description:
      "Row in the history of a string. {name} is a person, an API key, the agent or a service",
  },
  translated: {
    defaultMessage: "{name} translated the string",
    id: "59Kz2abIkn",
    description:
      "Row in the history of a string. {name} is a person, an API key, the agent or a service",
  },
  translatedInJob: {
    defaultMessage: "{name} translated the string in a job",
    id: "3H8mQGbcD1",
    description:
      "Row in the history of a string. {name} is a person, an API key, the agent or a service",
  },
  restored: {
    defaultMessage: "{name} restored an earlier version",
    id: "XLFFYBwE/2",
    description:
      "Row in the history of a string. {name} is a person, an API key, the agent or a service",
  },
  restoredFrom: {
    defaultMessage: "{name} restored the version from {date}",
    id: "z4Ezrf8v+b",
    description:
      "Row in the history of a string. {name} is a person, an API key, the agent or a service. {date} is the day and time of the version, such as Dec 4, 2:30 PM",
  },
  undone: {
    defaultMessage: "{name} undid a change",
    id: "+Ye/dpL9b2",
    description:
      "Row in the history of a string. {name} is a person, an API key, the agent or a service. The string went back to its text from before",
  },
  approved: {
    defaultMessage: "{name} approved the translation",
    id: "vZ97MDCS31",
    description:
      "Row in the history of a string. {name} is a person, an API key, the agent or a service",
  },
  rejected: {
    defaultMessage: "{name} rejected the translation",
    id: "AeDA7kHeuK",
    description:
      "Row in the history of a string. {name} is a person, an API key, the agent or a service",
  },
  sentBack: {
    defaultMessage: "{name} sent the translation back to review",
    id: "jUrrsmRQvG",
    description:
      "Row in the history of a string. {name} is a person, an API key, the agent or a service",
  },
  statusChanged: {
    defaultMessage: "{name} changed the status",
    id: "8lVbBnkZjH",
    description:
      "Row in the history of a string. {name} is a person, an API key, the agent or a service. The new status stands below it",
  },
  sourceApproved: {
    defaultMessage: "{name} approved the source text",
    id: "0bVWqOq92F",
    description:
      "Row in the history of a string. {name} is a person, an API key, the agent or a service",
  },
  sourceSentBack: {
    defaultMessage: "{name} sent the source text back to review",
    id: "mLrhZIbES8",
    description:
      "Row in the history of a string. {name} is a person, an API key, the agent or a service",
  },
  locked: {
    defaultMessage: "{name} locked the string",
    id: "gfW330SqO4",
    description:
      "Row in the history of a string. {name} is a person, an API key, the agent or a service",
  },
  unlocked: {
    defaultMessage: "{name} unlocked the string",
    id: "pwnoAoCisq",
    description:
      "Row in the history of a string. {name} is a person, an API key, the agent or a service",
  },
  hidden: {
    defaultMessage: "{name} hid the string",
    id: "jKqDfEvvOW",
    description:
      "Row in the history of a string. {name} is a person, an API key, the agent or a service",
  },
  unhidden: {
    defaultMessage: "{name} showed the string again",
    id: "c9lNKE2WsV",
    description:
      "Row in the history of a string. {name} is a person, an API key, the agent or a service. The string was hidden before",
  },
  commented: {
    defaultMessage: "{name} commented",
    id: "B9YpEtLHZ1",
    description:
      "Row in the history of a string. {name} is a person, an API key, the agent or a service",
  },
  qaIgnored: {
    defaultMessage: "{name} ignored a QA issue",
    id: "wluYk336n8",
    description:
      "Row in the history of a string. {name} is a person, an API key, the agent or a service",
  },
  qaReopened: {
    defaultMessage: "{name} reopened a QA issue",
    id: "cHcifqVBX8",
    description:
      "Row in the history of a string. {name} is a person, an API key, the agent or a service",
  },
  qaMarked: {
    defaultMessage: "{name} marked a QA error",
    id: "hFaCino0Kq",
    description:
      "Row in the history of a string. {name} is a person, an API key, the agent or a service",
  },
  qaRemoved: {
    defaultMessage: "{name} removed a marked QA error",
    id: "mEUAmmKoJX",
    description:
      "Row in the history of a string. {name} is a person, an API key, the agent or a service",
  },
  qaReclassified: {
    defaultMessage: "{name} reclassified a QA issue",
    id: "8NKzK/InOX",
    description:
      "Row in the history of a string. {name} is a person, an API key, the agent or a service",
  },
  other: {
    defaultMessage: "{name} changed the string",
    id: "ot8tXQLMRM",
    description:
      "Row in the history of a string. {name} is a person, an API key, the agent or a service. For any other kind of change",
  },
  textNotKept: {
    defaultMessage: "The text from this time was not kept.",
    id: "H/A//hk3/S",
    description: "Below an old edit in the history of a string, in place of what it changed",
  },
  savedPastQa: {
    defaultMessage: "Saved past QA warnings",
    id: "MFpolcuQoh",
    description:
      "Note in the history of a string on a translation someone saved despite QA warnings",
  },
  edits: {
    defaultMessage: "{count, plural, one {# edit} other {# edits}}",
    id: "V1ocWiASpt",
    description:
      "Opens the single edits of a row in the history of a string that stands for several",
  },
  undoRestore: {
    defaultMessage: "Undo",
    id: "GfXcMP9eGN",
    description: "Button on a version that someone restored. It puts back the version from before",
  },
  undoCount: {
    defaultMessage: "{count, plural, one {Undo in # string} other {Undo in # strings}}",
    id: "c+urCap7hC",
    description: "Button that reverts every string changed by the same save, job or import",
  },
  older: {
    defaultMessage: "Older changes",
    id: "Ad0Y25+2XI",
    description: "Button that loads older rows of a history",
  },
  loadError: {
    defaultMessage: "Couldn't load the history.",
    id: "XLUQwKvd2F",
    description: "Shown when the history of a string fails to load",
  },
  olderError: {
    defaultMessage: "Couldn't load older changes.",
    id: "UCJBsQZnRD",
    description: "Shown under the history of a string when its older rows fail to load",
  },
  empty: {
    defaultMessage: "Nothing has changed yet. Edits, approvals and comments will show here.",
    id: "NUfVk/SutK",
    description: "Shown when a string has no history",
  },
  emptyText: {
    defaultMessage: "No translation",
    id: "3UkcudWLuJ",
    description: "Shown in place of the text of a version that has no translation",
  },
  restore: {
    defaultMessage: "Restore this version",
    id: "d6KTrf9M6t",
    description: "Button that puts back an earlier version of a translation",
  },
  restoring: {
    defaultMessage: "Restoring…",
    id: "NPC+HNEkmS",
    description: "Restore button label while the restore is saving",
  },
  restoreConflict: {
    defaultMessage:
      "The translation changed since you opened it. Check the latest version and try again.",
    id: "OpB2i3IEeF",
    description: "Toast when a restore is refused because someone saved a newer version",
  },
  restoreLocked: {
    defaultMessage: "This string is locked, so it can't be restored.",
    id: "IiGIsIulPY",
    description: "Toast when a restore is refused because the string is locked",
  },
  restoreSourceReview: {
    defaultMessage:
      "The source text waits for review. You can restore a version once it's approved.",
    id: "ZcuqNyX91R",
    description: "Toast when a restore is refused because the source text is not approved yet",
  },
  restoreFailed: {
    defaultMessage: "Couldn't restore the version.",
    id: "5EcTuIhv68",
    description: "Toast when restoring a version fails",
  },
  undo: {
    defaultMessage: "Undo this change everywhere",
    id: "Zb22wxn7AC",
    description: "Button that reverts every string changed by the same save, job or import",
  },
  undoTitle: {
    defaultMessage: "Undo this change?",
    id: "3+8Uc1x711",
    description: "Title of the dialog confirming an undo of a whole operation",
  },
  undoDescription: {
    defaultMessage:
      "Every string this save, job or import changed goes back to its earlier version. Strings edited or locked since are left as they are.",
    id: "1QYMtpg2la",
    description: "Body of the dialog confirming an undo of a whole operation",
  },
  undoConfirm: {
    defaultMessage: "Undo",
    id: "H1mHG3+GcH",
    description: "Confirm button in the undo dialog",
  },
  undoCancel: {
    defaultMessage: "Cancel",
    id: "Y6NpL+kok1",
    description: "Cancel button in the undo dialog",
  },
  undoDone: {
    defaultMessage: "{count, plural, one {# string reverted.} other {# strings reverted.}}",
    id: "fqWM4WHCZ9",
    description: "Toast after undoing an operation, with how many strings were reverted",
  },
  undoSkipped: {
    defaultMessage:
      "{count, plural, one {# string was left as it is because it changed, is locked or waits for source review.} other {# strings were left as they are because they changed, are locked or wait for source review.}}",
    id: "hQCRN1Wnk2",
    description: "Second line of the undo toast, with how many strings were not reverted",
  },
  undoTooLarge: {
    defaultMessage: "This change touched too many strings to undo at once.",
    id: "+TJHvPmpRP",
    description: "Toast when an operation is too large to undo",
  },
  undoFailed: {
    defaultMessage: "Couldn't undo the change.",
    id: "mc+bq1Rw5i",
    description: "Toast when undoing an operation fails",
  },
  current: {
    defaultMessage: "Current",
    id: "5PujJrZ8+Q",
    description: "Badge on the version a translation holds now",
  },
  originHint: {
    defaultMessage: "Who wrote this version's text",
    id: "3NrP0LUpMJ",
    description:
      "Tooltip on the icon and word that say who wrote a version's text, such as AI or Person",
  },
  editedAfterApproval: {
    defaultMessage: "Edited after approval",
    id: "rfFkOtum0M",
    description:
      "Flag on a string's activity entry for an edit made after the translation was last approved",
  },
  filterLabel: {
    defaultMessage: "Show",
    id: "b4ge3jKv7n",
    description: "Accessible label of the filter chips on a string's Activity tab",
  },
  filterAll: {
    defaultMessage: "All",
    id: "7HaGZStA4v",
    description: "Activity tab filter chip: every entry",
  },
  filterApprovals: {
    defaultMessage: "Approvals",
    id: "Y4bXbZO8Qe",
    description: "Activity tab filter chip: approvals and send-backs only",
  },
  filterEdits: {
    defaultMessage: "Edits",
    id: "GLKkglKpIQ",
    description: "Activity tab filter chip: translation edits only",
  },
  filterComments: {
    defaultMessage: "Comments",
    id: "TgUFYUI7LC",
    description: "Activity tab filter chip: comments only",
  },
  filterEmpty: {
    defaultMessage: "Nothing of this kind yet.",
    id: "F/fB2ynvbi",
    description: "Shown on a string's Activity tab when the chosen filter leaves no entries",
  },
});
