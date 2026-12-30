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

export const memoryEntryReviewMessages = defineMessages({
  reviewApproved: {
    defaultMessage: "Approved",
    id: "yDRqU0S/W9",
    description: "Approved review status for a translation memory entry",
  },
  reviewPending: {
    defaultMessage: "Draft",
    id: "rHzxDmrDRL",
    description: "Draft review status for an unreviewed translation memory entry",
  },
  reviewRejected: {
    defaultMessage: "Rejected",
    id: "vch5agnkDa",
    description: "Rejected review status for a translation memory entry",
  },
  reviewArchived: {
    defaultMessage: "Archived",
    id: "b+xZXiYaOf",
    description: "Status of a translation memory entry that is kept but never suggested",
  },
  label: {
    defaultMessage: "Review state",
    id: "0nW7em+81a",
    description: "Label of the control that sets the review state of a translation memory entry",
  },
  effectApproved: {
    defaultMessage: "Projects can reuse this entry as soon as you save.",
    id: "eOgRwYzqbN",
    description: "Explains what saving a translation memory entry as approved does",
  },
  effectPending: {
    defaultMessage: "Projects do not reuse this entry until someone approves it.",
    id: "XbTmSqbrdd",
    description: "Explains what saving a translation memory entry as a draft does",
  },
  effectRejected: {
    defaultMessage: "Projects do not reuse this entry.",
    id: "Fi3qi10AZW",
    description: "Explains what saving a translation memory entry as rejected does",
  },
  effectKeepApproved: {
    defaultMessage:
      "This entry is approved and stays approved. Projects reuse the new version as soon as you save.",
    id: "dZvHZvKZoI",
    description:
      "Explains what happens when someone edits an approved translation memory entry and keeps it approved",
  },
  effectBackToDraft: {
    defaultMessage:
      "This entry is approved now. Saving sends it back to draft, and projects stop reusing it until someone approves it.",
    id: "OYY3L0yn0Z",
    description:
      "Explains what happens when someone edits an approved translation memory entry and makes it a draft",
  },
  effectNowRejected: {
    defaultMessage: "This entry is approved now. Saving rejects it, and projects stop reusing it.",
    id: "dH6bwUKxUV",
    description: "Explains what happens when someone rejects an approved translation memory entry",
  },
});
