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

export const contentEditorSegmentStatusMessages = defineMessages({
  pending: {
    defaultMessage: "Untranslated",
    id: "pmgrWye2G2",
    description: "CAT segment status label for segments without a target translation",
  },
  needsReview: {
    defaultMessage: "Needs review",
    id: "18VKZNqtbO",
    description: "CAT segment status label for translated segments awaiting review",
  },
  reviewed: {
    defaultMessage: "Approved",
    id: "kGM2czQvBa",
    description: "CAT segment status label for approved segments",
  },
  skipped: {
    defaultMessage: "Skipped",
    id: "9Pt2hFyO/v",
    description: "CAT segment status label for skipped segments",
  },
  statusDotAria: {
    defaultMessage: "Status: {status}",
    id: "ecBrADENW6",
    description: "Accessible label for segment status indicator dot in the CAT queue",
  },
});
