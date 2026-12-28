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

export const packComparisonMessages = defineMessages({
  comparisonTitle: {
    defaultMessage: "Translation differences",
    id: "HIrWd1utlZ",
    description: "Heading above the comparison of translations of two versions",
  },
  comparisonHint: {
    defaultMessage: "Compares what each version has live now.",
    id: "9ac9V0NaHH",
    description: "Hint: the comparison uses published releases",
  },
  comparisonNone: {
    defaultMessage:
      "Link a string distribution to the control and to another version to compare their translations. An experiment that only uses flags does not need one.",
    id: "bQDFGzPQqZ",
    description: "Shown when fewer than two versions link content",
  },
  comparisonAgainst: {
    defaultMessage: "Compare with",
    id: "TSg80V7+Yl",
    description: "Label of the select for the version compared with the control",
  },
  comparisonLocale: {
    defaultMessage: "Language",
    id: "PotxCALsup",
    description: "Label of the select for the language",
  },
  comparisonEmpty: {
    defaultMessage: "No differences in this language.",
    id: "H+wfhJTwEg",
    description: "Shown when both versions have the same strings in this language",
  },
  comparisonNotLive: {
    defaultMessage: "Publish both distributions to compare them.",
    id: "/ibDtO0Rww",
    description: "Shown when one side has no release",
  },
  comparisonTruncated: {
    defaultMessage:
      "{count, plural, one {Only the first # difference is listed.} other {Only the first # differences are listed.}}",
    id: "ry4PPYGRzW",
    description: "Shown when the list of differences was cut",
  },
  comparisonKey: {
    defaultMessage: "String",
    id: "pWlbesGwHT",
    description: "Table column: string key",
  },
  comparisonMissing: {
    defaultMessage: "Not in this version",
    id: "NhrRugh8QW",
    description: "Table cell: the version does not have this string",
  },
  comparisonLocaleOption: {
    defaultMessage: "{locale} ({count, number})",
    id: "dFhZUOgAE4",
    description: "Option: a language and its number of differences",
  },
  coverageTitle: {
    defaultMessage: "Language coverage",
    id: "YhdwYPVCUx",
    description: "Heading above the languages each linked distribution has",
  },
  coverageAll: {
    defaultMessage: "Every linked version has the same languages.",
    id: "sJFvbm1SAS",
    description: "Shown when every linked distribution has the same languages",
  },
  coverageMissing: {
    defaultMessage: "{locale} is missing from {versions}",
    id: "pUqOrJiQQL",
    description: "One language missing from some versions. versions is a list of names",
  },
});
