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

export const contentEditorSegmentActivityListMessages = defineMessages({
  kindApproval: {
    defaultMessage: "Approved",
    id: "OOnlyYpOaQ",
    description: "Label on a string's activity entry where someone approved the translation",
  },
  kindSendBack: {
    defaultMessage: "Back to review",
    id: "GngpxvBsuo",
    description:
      "Label on a string's activity entry where the translation was sent back to review, rejected, or reset after a source change",
  },
  kindQaOverride: {
    defaultMessage: "QA override",
    id: "1tDu22UpvI",
    description:
      "Label on a string's activity entry where someone saved the translation despite blocking QA checks",
  },
  kindLock: {
    defaultMessage: "Lock",
    id: "7yZOM3EE/r",
    description: "Label on a string's activity entry where the string was locked or unlocked",
  },
  kindVisibility: {
    defaultMessage: "Visibility",
    id: "t6nnuL/NkG",
    description: "Label on a string's activity entry where the string was hidden or shown again",
  },
  kindEdit: {
    defaultMessage: "Edit",
    id: "Oc1/NqNwQy",
    description: "Label on a string's activity entry where the translation text changed",
  },
  kindComment: {
    defaultMessage: "Comment",
    id: "2jPgsruaF1",
    description: "Label on a string's activity entry where someone commented",
  },
  kindQa: {
    defaultMessage: "QA",
    id: "1OiBZswO6o",
    description: "Label on a string's activity entry for a QA reviewer action",
  },
  kindOther: {
    defaultMessage: "Activity",
    id: "mOHGr3Qx1/",
    description: "Label on a string's activity entry of any other kind",
  },
  editedAfterApproval: {
    defaultMessage: "Edited after approval",
    id: "rfFkOtum0M",
    description:
      "Flag on a string's activity entry for an edit made after the translation was last approved",
  },
  summaryApproved: {
    defaultMessage: "Approved by {name} · {time}",
    id: "n7TleQti2j",
    description:
      "Status line at the top of a string's Activity tab; {name} is who approved it and {time} is relative, such as 7 days ago",
  },
  summaryNeedsReview: {
    defaultMessage: "Needs review since {time}",
    id: "YMiM/YvBaG",
    description:
      "Status line at the top of a string's Activity tab when it was last sent back to review; {time} is relative, such as 2 hours ago",
  },
  summaryEdited: {
    defaultMessage: "Last edited by {name} · {time}",
    id: "rMK0/SkTa2",
    description:
      "Status line at the top of a string's Activity tab when it was never approved; {name} is who edited it last and {time} is relative",
  },
  summaryEditedAfterApproval: {
    defaultMessage: "{count, plural, one {# edit} other {# edits}} since then",
    id: "4UF/r9fm+d",
    description:
      "Note after the approval status line at the top of a string's Activity tab, counting edits made after the approval",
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
  changeLabel: {
    defaultMessage: "Change",
    id: "JpBv4X/0q4",
    description: "Accessible label of the inline before and after text on a translation edit",
  },
});
