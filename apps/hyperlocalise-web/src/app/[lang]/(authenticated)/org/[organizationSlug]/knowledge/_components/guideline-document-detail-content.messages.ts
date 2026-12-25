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

export const guidelineDocumentDetailMessages = defineMessages({
  backToGuideline: {
    defaultMessage: "Back to Guideline",
    id: "APcdnMv7h1",
    description: "Link back to the Guideline page",
  },
  loadFailed: {
    defaultMessage: "Couldn't load this guideline document.",
    id: "6d60a2Dz4m",
    description: "Error when a guideline document fails to load",
  },
  allLocales: {
    defaultMessage: "All locales",
    id: "vnzJD4KSDt",
    description: "Label when a guideline document applies to every locale",
  },
  characters: {
    defaultMessage: "{count, plural, one {# character} other {# characters}}",
    id: "35dJGlix/R",
    description: "Character count for a guideline document",
  },
  mandatory: {
    defaultMessage: "Always apply",
    id: "Si4jICTmG4",
    description: "Label for the switch that makes a guideline document mandatory",
  },
  updateFailed: {
    defaultMessage: "Couldn't update this document.",
    id: "vqTN2vHJyc",
    description: "Error when updating a guideline document fails",
  },
  edit: {
    defaultMessage: "Edit",
    id: "5XYzcl7mI9",
    description: "Edit a guideline document",
  },
  download: {
    defaultMessage: "Download",
    id: "af1UaJxl66",
    description: "Download the original uploaded guideline file",
  },
  downloadFailed: {
    defaultMessage: "Couldn't download this document.",
    id: "5h2ZtSAarw",
    description: "Error when downloading a guideline document fails",
  },
  contentTitle: {
    defaultMessage: "Content",
    id: "055hetinld",
    description: "Section title for a guideline document's content",
  },
  emptyContentTitle: {
    defaultMessage: "No content yet",
    id: "89WyBBZY4w",
    description: "Title when a guideline document has no preview text",
  },
  emptyContentDescription: {
    defaultMessage: "This guideline has no preview text yet.",
    id: "ogrSf/4R6X",
    description: "Description when a guideline document has no preview text",
  },
  ready: {
    defaultMessage: "Ready",
    id: "9drYyND719",
    description: "Status badge for a processed guideline document",
  },
  processing: {
    defaultMessage: "Processing",
    id: "onfNK0asbY",
    description: "Status badge for a guideline document being processed",
  },
  failed: {
    defaultMessage: "Failed",
    id: "lP4Izq5iD2",
    description: "Status badge for a failed guideline document",
  },
  binaryContentNotice: {
    defaultMessage:
      "Preview is not available for this file type. Use Download to save the original file.",
    id: "kfgkg2ouHx",
    description: "Notice when a guideline document has no text preview",
  },
  allProjects: {
    defaultMessage: "All projects",
    id: "g8gnaUHXWY",
    description: "Label when a guideline document applies to every project",
  },
  selectedProjects: {
    defaultMessage: "Selected projects",
    id: "F9o6jDn1w9",
    description: "Label when a guideline document is scoped to selected projects",
  },
  unlinked: {
    defaultMessage: "Page unlinked",
    id: "f3/Biyi0Jj",
    description:
      "Shown for two seconds beside Edit after someone unlinked the guideline from its Notion page, so its text can be edited here",
  },
});
