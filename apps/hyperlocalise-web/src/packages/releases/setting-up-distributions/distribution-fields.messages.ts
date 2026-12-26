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

export const distributionFieldsMessages = defineMessages({
  chooseFiles: {
    defaultMessage: "Choose files",
    id: "3P/AhV/9fd",
    description: "What to do in the source files of a distribution while none is chosen",
  },
  searchFiles: {
    defaultMessage: "Search files",
    id: "YWY7RrTOo0",
    description: "Placeholder of the search field in the list of source files of a distribution",
  },
  allFiles: {
    defaultMessage: "{count, plural, one {# file} other {All # files}}",
    id: "DPLstZCsLq",
    description:
      "Value of the source files of a distribution when every file of the branch is chosen",
  },
  someFiles: {
    defaultMessage: "{count, number} of {total, plural, one {# file} other {# files}}",
    id: "ZVSzIrNXRZ",
    description:
      "Value of the source files of a distribution when some files of the branch are chosen, such as 3 of 12 files",
  },
  missingFile: {
    defaultMessage: "No longer on this branch",
    id: "D/t/HSWvT6",
    description:
      "Name of a file that was removed from the branch after it was added to a distribution",
  },
  chooseLocales: {
    defaultMessage: "Choose languages",
    id: "9kaYMaxiwm",
    description: "What to do in the locales of a distribution while none is chosen",
  },
  noLocales: {
    defaultMessage: "This project has no languages yet.",
    id: "5B2L1RnoLe",
    description: "Said in the list of locales of a distribution when the project has none",
  },
  searchDestination: {
    defaultMessage: "Deliver from…",
    id: "i5XLvKjsBx",
    description:
      "Placeholder of the search field in the list of places that apps can download a distribution from",
  },
  hostedDetail: {
    defaultMessage: "We store and serve the files. No setup needed.",
    id: "xtezCkQSVk",
    description:
      "Explains the hosted CDN in the list of places that apps can download a distribution from",
  },
  connectStorage: {
    defaultMessage: "Connect S3 storage",
    id: "gZX3muE3Qo",
    description:
      "Last row in the list of places that apps can download from. Opens a form that saves a new S3 bucket",
  },
  nameLabel: {
    defaultMessage: "Name",
    id: "yrv+7jidmf",
    description: "Label for the CDN distribution name field",
  },
  formatLabel: {
    defaultMessage: "Format",
    id: "QNe7QoZgvf",
    description: "Label for the CDN distribution format field",
  },
  branchLabel: {
    defaultMessage: "Branch",
    id: "X/GnAqc3SF",
    description: "Label for selecting a native version branch for a CDN distribution",
  },
  noFilesOnBranch: {
    defaultMessage: "This branch has no source files yet.",
    id: "l3DwRVMTDv",
    description: "Empty state when the selected branch has no files for a CDN distribution",
  },
});
