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
    defaultMessage: "Failed to load projects",
    id: "bWH4AOzvwJ",
    description: "Fallback error when projects fail to load on the translation memories page",
  },
  loadCredentialsFailed: {
    defaultMessage: "Failed to load provider credentials ({status})",
    id: "3BQQgDQPHy",
    description: "Error when TMS provider credentials fail to load",
  },
  loadProviderMemoriesFailed: {
    defaultMessage: "Failed to load provider translation memories ({status})",
    id: "ej+FsoZqXe",
    description: "Error when live provider translation memories fail to load",
  },
  loadMemoriesFailed: {
    defaultMessage: "Failed to load translation memories ({status})",
    id: "QIfhx7Pg8A",
    description: "Error when workspace translation memories fail to load",
  },
  createMemoryFailed: {
    defaultMessage: "Unable to create translation memory",
    id: "2AHzit242a",
    description: "Fallback error when creating a translation memory fails",
  },
  memoryCreatedAndImported: {
    defaultMessage: "Translation memory created. Import started.",
    id: "svlHtA8AVW",
    description: "Toast after a translation memory is created and a TMX or CSV import starts",
  },
  importAfterCreateFailed: {
    defaultMessage: "Translation memory created, but the file could not be imported.",
    id: "ht4R+ZpGJt",
    description: "Toast when memory creation succeeds but the follow-up TMX or CSV import fails",
  },
  importUploadFailed: {
    defaultMessage: "The file could not be uploaded, so no memory was created. Try again.",
    id: "rru3WOfFnM",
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
