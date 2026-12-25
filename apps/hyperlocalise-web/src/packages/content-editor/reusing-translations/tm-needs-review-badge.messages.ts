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

export const contentEditorTmNeedsReviewBadgeMessages = defineMessages({
  needsReview: {
    defaultMessage: "Needs review",
    id: "ofDUEsI+bE",
    description:
      "Badge on a translation memory match whose memory entry has not been approved yet, for example one imported from a TMX file",
  },
  needsReviewHint: {
    defaultMessage: "This memory entry is pending review. It is not used for pre-translation.",
    id: "lbo0Te/Zks",
    description:
      "Tooltip on the Needs review badge of a translation memory match, explaining that unapproved memory is shown to translators but never filled in automatically",
  },
});
