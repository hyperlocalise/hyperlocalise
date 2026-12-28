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

export const notionPushUiMessages = defineMessages({
  pushButton: {
    defaultMessage: "Push to Notion",
    id: "q0EJ7+9UT9",
    description: "Button that opens the dialog to write approved translations to Notion",
  },
  pushQueued: {
    defaultMessage: "Notion push queued",
    id: "lkhINcvYcy",
    description: "Toast after a Notion push automation run is queued",
  },
  pushFailed: {
    defaultMessage: "Couldn't start the Notion push",
    id: "QHbxVRDtA/",
    description: "Toast when queuing a Notion push automation run fails",
  },
  selectDocumentsTitle: {
    defaultMessage: "Push to Notion",
    id: "MLcySQHmgL",
    description: "Title of the Content editor dialog for choosing Notion pages to push",
  },
  selectDocumentsDescription: {
    defaultMessage:
      "Choose which imported pages to update. Each language is written to a page of its own once all of its text is approved.",
    id: "NMbV3f1JUU",
    description: "Description of the Notion page picker dialog",
  },
  searchDocumentsLabel: {
    defaultMessage: "Search pages",
    id: "OXN/jcX34Y",
    description: "Accessible label for the Notion page search field",
  },
  loadingDocuments: {
    defaultMessage: "Loading pages",
    id: "ZXyJ0Rt0Tp",
    description: "Shown while imported Notion pages load",
  },
  loadDocumentsError: {
    defaultMessage: "Couldn't load pages",
    id: "wUQL83CTBO",
    description: "Error when imported Notion pages fail to load",
  },
  noDocuments: {
    defaultMessage: "No imported pages",
    id: "u4Bzspi3mD",
    description: "Empty state when a Notion automation has no imported pages",
  },
  noMatchingDocuments: {
    defaultMessage: "No matching pages",
    id: "juGe1b8s1K",
    description: "Empty state when page search matches nothing",
  },
  pushSelectedDocuments: {
    defaultMessage: "Push {count, plural, one {# page} other {# pages}}",
    id: "OsPfvwW7+X",
    description: "Confirm writing the translations of the selected pages to Notion",
  },
  pushPolicyOverwrite: {
    defaultMessage: "Replaces translated pages that were changed in Notion",
    id: "SkKCFxduFF",
    description: "Note in the Notion push dialog when the automation may replace edited pages",
  },
  pushPolicyKeep: {
    defaultMessage: "Skips translated pages that were changed in Notion",
    id: "lSE3ZOTq37",
    description: "Note in the Notion push dialog when the automation leaves edited pages alone",
  },
});
