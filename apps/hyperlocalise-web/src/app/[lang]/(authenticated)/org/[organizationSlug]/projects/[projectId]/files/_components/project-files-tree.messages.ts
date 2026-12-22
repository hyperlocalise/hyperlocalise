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

export const projectFilesTreeMessages = defineMessages({
  ariaLabel: {
    defaultMessage: "Project files",
    id: "rOUXYb0uIa",
    description: "Accessible name for the project files tree",
  },
  searchFiles: {
    defaultMessage: "Search files",
    id: "ZsYP7x8uWu",
    description: "Accessible label for the project files tree search input",
  },
  searchEmpty: {
    defaultMessage: "No files match this search.",
    id: "v7stzZ3Xhj",
    description: "Empty state in the project files tree when no file matches the search",
  },
  providerFile: {
    defaultMessage: "Provider file",
    id: "P9C1n98DZ2",
    description: "Metadata label for a TMS provider file resource in the files tree",
  },
  providerKey: {
    defaultMessage: "Provider key",
    id: "D/ZccJ6VSq",
    description: "Metadata label for a TMS provider key resource in the files tree",
  },
  uploaded: {
    defaultMessage: "Uploaded",
    id: "7mOZ9ibLkT",
    description: "Status badge when a native project file has no latest job",
  },
  extractionFailed: {
    defaultMessage: "Extraction failed",
    id: "JFn0km+KLn",
    description: "Status badge when segment extraction failed for a native project file",
  },
  extractionFailedTitle: {
    defaultMessage: "Segment extraction failed: {error}",
    id: "klLgOaggNz",
    description:
      "Tooltip on the failed-extraction badge in the files tree, with the parser's reason",
  },
  hidden: {
    defaultMessage: "Hidden",
    id: "5My8WoUYP+",
    description: "Files tree marker for a file whose strings are all hidden from translators",
  },
  hiddenTitle: {
    defaultMessage: "All strings in this file are hidden from translators",
    id: "EYc+zrfrbQ",
    description: "Tooltip for the hidden marker in the files tree",
  },
  progressTitle: {
    defaultMessage:
      "Translated {translated}% · Approved {approved}% · {total, plural, one {# string} other {# strings}}",
    id: "Dzv9fpgY9X",
    description:
      "Tooltip for the translated and approved percentages shown next to a file in the files tree",
  },
});
