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

export const memoryImportOptionsFieldsMessages = defineMessages({
  importReviewStatusLabel: {
    defaultMessage: "Imported entries",
    id: "g30eXQrWJQ",
    description: "Label for choosing the review status translation memory import gives new entries",
  },
  importReviewStatusPending: {
    defaultMessage: "Need review",
    id: "22y8hufwew",
    description: "Import option: imported translation memory entries wait for review",
  },
  importReviewStatusApproved: {
    defaultMessage: "Approved",
    id: "NdqFRvhEpU",
    description: "Import option: imported translation memory entries are approved",
  },
  importConflictModeLabel: {
    defaultMessage: "When an entry already exists",
    id: "kKwbvRCuTC",
    description:
      "Label for choosing what a translation memory import does with entries whose source already exists",
  },
  importConflictModeAdd: {
    defaultMessage: "Keep existing",
    id: "gmtfWMalbi",
    description:
      "Import option: skip file units whose source already has a translation memory entry",
  },
  importConflictModeOverwrite: {
    defaultMessage: "Overwrite",
    id: "JcKI+VZHx5",
    description:
      "Import option: replace existing translation memory entries with the file's translations",
  },
});
