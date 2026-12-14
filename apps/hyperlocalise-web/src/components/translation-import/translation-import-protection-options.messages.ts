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

export const translationImportProtectionOptionsMessages = defineMessages({
  overwriteApproved: {
    defaultMessage: "Replace approved translations",
    id: "7jInUqJxnj",
    description:
      "Import option that lets the file overwrite translations that are already approved",
  },
  overwriteApprovedHelp: {
    defaultMessage: "When off, approved translations keep their text.",
    id: "qB6SgWbboP",
    description: "Help text under the import option that overwrites approved translations",
  },
  allowEqualToSource: {
    defaultMessage: "Import rows that match the source text",
    id: "HwGSGrMFeM",
    description:
      "Import option that keeps rows whose translation is the same as the source text instead of skipping them",
  },
  allowEqualToSourceHelp: {
    defaultMessage: "When off, rows left untranslated in the file are skipped.",
    id: "IBJt/jj/2z",
    description: "Help text under the import option that keeps rows equal to the source text",
  },
  reviewOnly: {
    defaultMessage:
      "Imported translations wait for review. Only reviewers and managers can approve on import.",
    id: "+5l2wlKeBI",
    description:
      "Note shown instead of the import approval control to people whose role cannot approve translations",
  },
});
