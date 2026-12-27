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

export const contentEditorTmDiffersBadgeMessages = defineMessages({
  differs: {
    defaultMessage: "Differs",
    id: "3vhE5xwdSF",
    description:
      "Badge on an exact translation memory match when the open string's translation says something else than the memory does",
  },
  differsHint: {
    defaultMessage:
      "The memory has another translation for this exact text. Use the match, or keep yours if you mean it.",
    id: "fkqfWPtuB1",
    description:
      "Tooltip on the Differs badge of a translation memory match. The match is an approved translation of the same source text, and the string's own translation is not the same",
  },
});
