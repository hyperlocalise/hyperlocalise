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

export const bulkActionMessages = defineMessages({
  bulkApprove: {
    defaultMessage: "Approve selected",
    id: "sPeeyibl9Y",
    description: "Bulk action to approve all selected CAT segments",
  },
  bulkSkip: {
    defaultMessage: "Skip selected",
    id: "zCn3UqvqWI",
    description: "Bulk action to skip all selected CAT segments",
  },
  bulkHide: {
    defaultMessage: "Hide selected",
    id: "wz/8hP0meZ",
    description: "Bulk action to hide selected native CAT source strings from translation jobs",
  },
  bulkUnhide: {
    defaultMessage: "Unhide selected",
    id: "/CNawd2WG2",
    description:
      "Bulk action to make selected native CAT source strings visible to translation jobs",
  },
  bulkLock: {
    defaultMessage: "Lock selected",
    id: "HazwWhJHjo",
    description: "Bulk action to lock selected CAT segments against accidental edits",
  },
  bulkUnlock: {
    defaultMessage: "Unlock selected",
    id: "RdS22zCv6k",
    description: "Bulk action to unlock selected CAT segments so they can be edited",
  },
  bulkApproveInLanguage: {
    defaultMessage: "Approve in {language}",
    id: "NM+znbA1FV",
    description:
      "Bulk action in the multilingual table: approve the selected strings' translations in one language, named by the toolbar's language picker",
  },
  bulkLockInLanguage: {
    defaultMessage: "Lock in {language}",
    id: "K+XUbo+2o8",
    description:
      "Bulk action in the multilingual table: lock the selected strings' translations in one language against edits",
  },
  bulkUnlockInLanguage: {
    defaultMessage: "Unlock in {language}",
    id: "MpFVCAtnHS",
    description:
      "Bulk action in the multilingual table: unlock the selected strings' translations in one language",
  },
  bulkEditTags: {
    defaultMessage: "Edit tags…",
    id: "RSwnlVqhIH",
    description: "Bulk action that adds or removes tags on the selected strings",
  },
  bulkEditLimits: {
    defaultMessage: "Set character limit…",
    id: "xBguYsL6ut",
    description: "Bulk action that sets or removes one character limit on the selected strings",
  },
  bulkDeleteComments: {
    defaultMessage: "Delete comments…",
    id: "q8Q+kMDmNW",
    description: "Bulk action that opens the dialog to delete the comments on the selected strings",
  },
  bulkCreateTask: {
    defaultMessage: "Add to a job…",
    id: "wVvdf3Ige1",
    description: "Bulk action that puts the selected strings into a new or open job for people",
  },
  bulkClearSelection: {
    defaultMessage: "Clear selection",
    id: "whr/nciIbp",
    description: "Bulk action to clear the current segment selection",
  },
});

export const contentEditorBulkProgressMessages = defineMessages({
  approve: {
    defaultMessage: "Approving strings",
    id: "PmwS5sT8ZY",
    description:
      "Content Editor bulk bar, beside the count while the selected strings are approved",
  },
  skip: {
    defaultMessage: "{count, plural, one {Skipping # string} other {Skipping # strings}}",
    id: "qnu2fslYxN",
    description: "Content Editor bulk bar, while the selected strings are being skipped",
  },
  hide: {
    defaultMessage: "{count, plural, one {Hiding # string} other {Hiding # strings}}",
    id: "h8pk5ttv1z",
    description: "Content Editor bulk bar, while the selected strings are being hidden",
  },
  unhide: {
    defaultMessage: "{count, plural, one {Showing # string} other {Showing # strings}}",
    id: "e/2nS9vg/C",
    description: "Content Editor bulk bar, while the selected strings are being unhidden",
  },
  lock: {
    defaultMessage: "{count, plural, one {Locking # string} other {Locking # strings}}",
    id: "Ym/UNama4u",
    description: "Content Editor bulk bar, while the selected strings are being locked",
  },
  unlock: {
    defaultMessage: "{count, plural, one {Unlocking # string} other {Unlocking # strings}}",
    id: "qrNR1BnHwp",
    description: "Content Editor bulk bar, while the selected strings are being unlocked",
  },
  approveSource: {
    defaultMessage:
      "{count, plural, one {Approving source text of # string} other {Approving source text of # strings}}",
    id: "NKZDNsqfbc",
    description: "Content Editor bulk bar, while the selected strings' source text is approved",
  },
});

export const contentEditorBulkBarMessages = defineMessages({
  select: {
    defaultMessage: "Select",
    id: "AXEaiv3hw7",
    description: "Button that turns on bulk selection in the Content Editor queue",
  },
  selectedCount: {
    defaultMessage: "{count, plural, one {# selected} other {# selected}}",
    id: "nSV3pblCAm",
    description: "Number of strings selected in the Content Editor bulk action bar",
  },
  selectAllVisible: {
    defaultMessage: "Select all loaded ({count})",
    id: "2WT/yGH514",
    description:
      "Bulk action bar button that ticks every string loaded so far, including ones scrolled out of view; count is how many are loaded",
  },
  more: {
    defaultMessage: "More",
    id: "PyrXpZW3dU",
    description: "Bulk action bar menu with less common bulk actions",
  },
  done: {
    defaultMessage: "Done",
    id: "iE2A3xoRIH",
    description: "Bulk action bar button that exits selection mode",
  },
  barAria: {
    defaultMessage: "Bulk actions",
    id: "jZp99wvTSu",
    description: "Accessible label for the Content Editor bulk action bar",
  },
});
