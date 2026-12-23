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

export const contextCoverageCardMessages = defineMessages({
  title: {
    defaultMessage: "Context coverage",
    id: "sa28CbYdiX",
    description: "Heading of the card that shows how many strings have a screenshot",
  },
  summary: {
    defaultMessage: "{percent} of strings have a screenshot ({covered, number} of {total, number})",
    id: "CP6njTW2i4",
    description:
      "Share of strings placed on a screenshot by hand or with an accepted match. percent is already formatted",
  },
  pendingSummary: {
    defaultMessage:
      "{count, plural, one {# more string has} other {# more strings have}} an automatic match waiting for review",
    id: "vJ8TmMryri",
    description:
      "Count of strings that automatic matching found on a screenshot but nobody has accepted yet",
  },
  barLabel: {
    defaultMessage: "Context coverage",
    id: "LLTj6v6QsK",
    description: "Accessible label of the context coverage bar",
  },
  uncoveredLink: {
    defaultMessage:
      "{count, plural, one {# string without context} other {# strings without context}}",
    id: "j2NZpDOv3D",
    description: "Link that opens the editor filtered to the strings on no screenshot",
  },
  pendingLink: {
    defaultMessage: "{count, plural, one {# unreviewed match} other {# unreviewed matches}}",
    id: "KcDc2ZIWDq",
    description:
      "Link that opens the editor filtered to the strings with only unreviewed automatic screenshot matches",
  },
  filesHeading: {
    defaultMessage: "By file",
    id: "DBwhJZo30V",
    description: "Heading of the per-file context coverage list",
  },
  noFile: {
    defaultMessage: "Strings without a file",
    id: "RhRJFQwVoY",
    description: "Row label for strings that belong to no source file",
  },
  fileUncoveredLink: {
    defaultMessage: "{count, number} without context",
    id: "C6t8CBQftF",
    description:
      "Link on a file row that opens the editor on that file's strings with no screenshot",
  },
  fileComplete: {
    defaultMessage: "All covered",
    id: "VYQ4VWo3tu",
    description: "Shown on a file row when every string of the file has a screenshot",
  },
  showAllFiles: {
    defaultMessage: "Show {count, plural, one {# file} other {all # files}}",
    id: "o5TbEdvcNw",
    description: "Button that expands the per-file context coverage list",
  },
  showFewerFiles: {
    defaultMessage: "Show fewer files",
    id: "WyS7K2a2gd",
    description: "Button that collapses the per-file context coverage list",
  },
  loadError: {
    defaultMessage: "Context coverage could not be loaded.",
    id: "viOp0T2LyU",
    description: "Shown when the context coverage request fails",
  },
  screenshotTitle: {
    defaultMessage: "Screenshot coverage",
    id: "ALEeyqeUXt",
    description: "Heading for coverage on the Screenshots page",
  },
  screenshotSummary: {
    defaultMessage: "{covered, number} of {total, number} strings covered",
    id: "xWEw1hu13W",
    description: "Summary of strings linked to a screenshot",
  },
  coveredLegend: {
    defaultMessage: "{count, number} covered",
    id: "F2IDdp3uhP",
    description: "Legend for strings covered by a screenshot",
  },
  filesToggle: {
    defaultMessage: "Coverage by file",
    id: "ldsy0A9kEU",
    description: "Toggle to show the per-file screenshot coverage list",
  },
  filesHide: {
    defaultMessage: "Hide file coverage",
    id: "yphJpfX27A",
    description: "Toggle to hide the per-file screenshot coverage list",
  },
});
