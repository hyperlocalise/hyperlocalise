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
"use client";

import { defineMessages } from "react-intl";

export const workspaceMemoryEntriesMessages = defineMessages({
  moreFailed: {
    defaultMessage: "Couldn't load more entries",
    id: "tXN2Py+LBc",
    description:
      "Says that the next entries of a translation memory did not load, after a press on Show more",
  },
  error: {
    defaultMessage: "Couldn't load entries.",
    id: "ycIN0wql4U",
    description: "Error state when translation memory entries fail to load",
  },
  invalidCursor: {
    defaultMessage: "The list has changed, so it starts at the first entries again.",
    id: "EKFX8B04uH",
    description: "Status announced when a translation memory entry cursor can no longer be used",
  },
  bulkReviewFailed: {
    defaultMessage: "Couldn't update the selected entries.",
    id: "c3DSbQ+pyd",
    description: "Error shown when bulk translation memory review fails",
  },
  bulkApproved: {
    defaultMessage: "{count, plural, one {Approved # entry} other {Approved # entries}}",
    id: "jdB1QCPixr",
    description: "Toast after approving translation memory entries",
  },
  bulkRejected: {
    defaultMessage: "{count, plural, one {Rejected # entry} other {Rejected # entries}}",
    id: "hInJax4uyv",
    description: "Toast after rejecting translation memory entries",
  },
  bulkReturnedToDraft: {
    defaultMessage:
      "{count, plural, one {Returned # entry to draft} other {Returned # entries to draft}}",
    id: "CawJip/lh8",
    description: "Toast after sending translation memory entries back to draft",
  },
  bulkReviewStopped: {
    defaultMessage:
      "{count, plural, one {Stopped after updating # entry} other {Stopped after updating # entries}}",
    id: "FNQIyzX++c",
    description: "Toast after a bulk translation memory approve or reject is stopped part way",
  },
  bulkReviewInterrupted: {
    defaultMessage:
      "{count, plural, one {# entry was updated before this failed: {reason}} other {# entries were updated before this failed: {reason}}}",
    id: "mKLonMpCen",
    description:
      "Error toast when a bulk translation memory approve or reject fails after some batches were saved",
  },
  bulkDeleteFailed: {
    defaultMessage: "Couldn't delete the selected entries.",
    id: "tN5W17hqE0",
    description: "Error shown when bulk translation memory delete fails",
  },
  bulkDeleted: {
    defaultMessage: "{count, plural, one {Deleted # entry} other {Deleted # entries}}",
    id: "tcR6O6Wybu",
    description: "Toast after deleting translation memory entries",
  },
  bulkDeleteStopped: {
    defaultMessage:
      "{count, plural, one {Stopped after deleting # entry} other {Stopped after deleting # entries}}",
    id: "4bM86kEWgk",
    description: "Toast after a bulk translation memory delete is stopped part way",
  },
  bulkDeleteInterrupted: {
    defaultMessage:
      "{count, plural, one {# entry was deleted before this failed: {reason}} other {# entries were deleted before this failed: {reason}}}",
    id: "ojJyWWk8Mw",
    description:
      "Error toast when a bulk translation memory delete fails after some batches were deleted",
  },
});
