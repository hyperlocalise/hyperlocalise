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

export const rowChecksMessages = defineMessages({
  formatCheckFail: {
    defaultMessage: "Format & QA failed: {count, plural, one {# issue} other {# issues}}",
    id: "UuLGfkwp2R",
    description: "Accessible label for side-by-side format check failure icon",
  },
  formatCheckWarn: {
    defaultMessage: "Format & QA warning: {count, plural, one {# issue} other {# issues}}",
    id: "cdDl4Pymz/",
    description: "Accessible label for side-by-side format check warning icon",
  },
  formatCheckLoading: {
    defaultMessage: "Checking format & QA",
    id: "StSqQpNlpj",
    description: "Accessible label while side-by-side format checks are loading",
  },
  qaStatusClear: {
    defaultMessage: "No QA issues",
    id: "l5Sl5JTMnt",
    description: "Accessible label when a side-by-side row has no QA issues",
  },
  qaIssueSuggested: {
    defaultMessage: "Suggested: “{suggestion}”",
    id: "opC1K5h0/W",
    description: "Inline suggested replacement for the first QA issue",
  },
  qaIssueFix: {
    defaultMessage: "Fix",
    id: "uuh4ULLgCz",
    description: "Button to apply the suggested QA replacement",
  },
});
