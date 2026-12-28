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

export const placeholderPatternsFieldMessages = defineMessages({
  patternsPlaceholder: {
    defaultMessage: "\\[\\[\\w+\\]\\]",
    id: "XgwWkCr4oC",
    description:
      "Example regular expression shown in the empty custom placeholder patterns field; matches [[name]]",
  },
  patternErrorInvalid: {
    defaultMessage: "Line {line} is not a valid regular expression.",
    id: "jhaXEyezy6",
    description: "Validation error for an invalid custom placeholder pattern",
  },
  patternErrorTooLong: {
    defaultMessage: "Line {line} is longer than {max} characters.",
    id: "Z73RWKPiOM",
    description: "Validation error for a custom placeholder pattern that is too long",
  },
  patternErrorUnsupported: {
    defaultMessage: "Line {line} uses lookaround or a backreference, which is not supported.",
    id: "p4EP3lBEdG",
    description: "Validation error for a custom placeholder pattern that uses unsupported syntax",
  },
  patternErrorMatchesEmpty: {
    defaultMessage: "Line {line} matches empty text. Make it match at least one character.",
    id: "qjQww08Liu",
    description: "Validation error for a custom placeholder pattern that can match an empty string",
  },
  patternErrorTooMany: {
    defaultMessage: "Use at most {max} patterns.",
    id: "qjLg/sUBaB",
    description: "Validation error when too many custom placeholder patterns are entered",
  },
  sampleLabel: {
    defaultMessage: "Test your patterns",
    id: "ck1HBQc2GC",
    description: "Label for a sample text field that previews custom placeholder matches",
  },
  samplePlaceholder: {
    defaultMessage: "Paste a source string",
    id: "Tkf+LdCpRA",
    description: "Placeholder text for the custom placeholder sample field",
  },
  sampleMatches: {
    defaultMessage: "{count, plural, one {# placeholder} other {# placeholders}}: {matches}",
    id: "9klX4rpx6h",
    description: "Lists the custom placeholders found in the sample text",
  },
  sampleNoMatches: {
    defaultMessage: "No placeholders match.",
    id: "P+ULCdr4tE",
    description: "Shown when no custom placeholder pattern matches the sample text",
  },
});
