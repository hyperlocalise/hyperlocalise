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
  stringsLeft: {
    defaultMessage: "{count, plural, one {# left} other {# left}}",
    id: "GF5QbRsY3h",
    description: "How many strings of a file or folder are still to translate, under its name",
  },
  stringsToReview: {
    defaultMessage: "{count, plural, one {# to review} other {# to review}}",
    id: "sTf45Zuvem",
    description:
      "How many translated strings of a file or folder wait for approval, under its name",
  },
  approved: {
    defaultMessage: "Approved",
    id: "8mM5Ywt682",
    description: "Under the name of a file or folder whose translations are all approved",
  },
  filesInFolder: {
    defaultMessage: "{count, plural, one {# file} other {# files}}",
    id: "CIPk2J/Io9",
    description: "How many files a folder of the files tree holds, under its name",
  },
  uploaded: {
    defaultMessage: "Uploaded",
    id: "7mOZ9ibLkT",
    description: "Status badge when a native project file has no latest job",
  },
  extractionFailed: {
    defaultMessage: "Couldn't read",
    id: "+o72bs2uFe",
    description: "Under the name of a project file whose text the app could not read",
  },
  extractionFailedTitle: {
    defaultMessage: "Couldn't read the text in this file: {error}",
    id: "BD9fBLUk7o",
    description:
      "Tooltip on a file in the files tree whose text the app could not read, with the parser's reason",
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
  allLanguagesProgressTitle: {
    defaultMessage:
      "Translated {translated}% · Approved {approved}% · {total, plural, one {# string} other {# strings}} in all languages together",
    id: "0ZUD/pXS6E",
    description:
      "Tooltip on a file in the files tree while the work in all languages is added up. A file with 10 strings and 3 languages has 30",
  },
  progressTitle: {
    defaultMessage:
      "Translated {translated}% · Approved {approved}% · {total, plural, one {# string} other {# strings}}",
    id: "Dzv9fpgY9X",
    description:
      "Tooltip for the translated and approved percentages shown next to a file in the files tree",
  },
});
