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

export const translationMemoriesPageContentMessages = defineMessages({
  loadProjectsFailed: {
    defaultMessage: "Couldn't load projects",
    id: "pkXmmpquj/",
    description: "Fallback error when projects fail to load on the translation memories page",
  },
  loadCredentialsFailed: {
    defaultMessage: "Couldn't load provider credentials ({status})",
    id: "dYF7V5YhzE",
    description: "Error when TMS provider credentials fail to load",
  },
  loadProviderMemoriesFailed: {
    defaultMessage: "Couldn't load provider translation memories ({status})",
    id: "qHWFdC1D0a",
    description: "Error when live provider translation memories fail to load",
  },
  loadMemoriesFailed: {
    defaultMessage: "Couldn't load translation memories ({status})",
    id: "FhDseOCdlz",
    description: "Error when workspace translation memories fail to load",
  },
  createMemoryFailed: {
    defaultMessage: "Couldn't create the translation memory",
    id: "7ksFiguPFG",
    description: "Fallback error when creating a translation memory fails",
  },
  memoryCreatedAndImported: {
    defaultMessage: "Translation memory created. Import started.",
    id: "svlHtA8AVW",
    description: "Toast after a translation memory is created and a TMX or CSV import starts",
  },
  importAfterCreateFailed: {
    defaultMessage: "Translation memory created, but the file couldn't be imported.",
    id: "Ko/TtvHKzl",
    description: "Toast when memory creation succeeds but the follow-up TMX or CSV import fails",
  },
  importUploadFailed: {
    defaultMessage: "Couldn't upload the file, so no memory was created. Try again.",
    id: "a+kG6/ezvV",
    description: "Toast when a new memory is removed again because its file could not be uploaded",
  },
  nameRequired: {
    defaultMessage: "Translation memory name is required.",
    id: "p+mx30+l3M",
    description: "Validation error when the create translation memory name field is empty",
  },
  importFileRequired: {
    defaultMessage: "Choose a file to import.",
    id: "iiz94jF8PW",
    description:
      "Validation error when creating a translation memory from a file without choosing one",
  },
  importFileInvalid: {
    defaultMessage: "Choose a TMX, XLIFF, XLSX, or CSV file.",
    id: "LVOntDwtdE",
    description: "Validation error when the create-memory upload is not a supported format",
  },
  importFileTooLarge: {
    defaultMessage:
      "This file is larger than the {maxMegabytes, number} MB import limit. Split it into smaller files.",
    id: "Scjzk6KF7u",
    description: "Error when a create-memory upload exceeds the documented size limit",
  },
});
