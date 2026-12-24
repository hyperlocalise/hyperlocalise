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

export const zendeskPushUiMessages = defineMessages({
  pushButton: {
    defaultMessage: "Push to Zendesk",
    id: "4446vEq8M/",
    description: "Button that opens the dialog to write approved translations to Zendesk",
  },
  pushQueued: {
    defaultMessage: "Zendesk push queued",
    id: "J40nMvy+4u",
    description: "Toast after a Zendesk push automation run is queued",
  },
  pushFailed: {
    defaultMessage: "Couldn't start the Zendesk push",
    id: "F5XZ9FWtpm",
    description: "Toast when queuing a Zendesk push automation run fails",
  },
  selectDocumentsTitle: {
    defaultMessage: "Push to Zendesk",
    id: "OLNRW/LjWV",
    description: "Title of the Content editor dialog for choosing Zendesk articles to push",
  },
  selectDocumentsDescription: {
    defaultMessage:
      "Choose which imported articles, sections and categories to update. Approved translations are saved as drafts, unless the automation publishes them.",
    id: "ygsUMW3nex",
    description: "Description of the Zendesk article picker dialog",
  },
  automationLabel: {
    defaultMessage: "Automation",
    id: "fPxGTZDFqB",
    description: "Label for choosing which Zendesk automation to push with",
  },
  searchDocumentsPlaceholder: {
    defaultMessage: "Search articles",
    id: "iuyrNO2N+1",
    description: "Placeholder for filtering imported Zendesk articles",
  },
  searchDocumentsLabel: {
    defaultMessage: "Search articles",
    id: "CyEh0XaqfL",
    description: "Accessible label for the Zendesk article search field",
  },
  selectAllDocuments: {
    defaultMessage: "Select all",
    id: "Zz6K2yM/Wl",
    description: "Select every imported Zendesk article in the push dialog",
  },
  clearDocumentSelection: {
    defaultMessage: "Clear",
    id: "Qe5K9Wp2wx",
    description: "Clear the Zendesk article selection",
  },
  loadingDocuments: {
    defaultMessage: "Loading articles",
    id: "WQKx0m1Wfr",
    description: "Shown while imported Zendesk articles load",
  },
  loadDocumentsError: {
    defaultMessage: "Couldn't load articles",
    id: "afZRt28pL3",
    description: "Error when imported Zendesk articles fail to load",
  },
  noDocuments: {
    defaultMessage: "No imported articles",
    id: "mYHGTBhh5I",
    description: "Empty state when a Zendesk automation has no imported articles",
  },
  noMatchingDocuments: {
    defaultMessage: "No matching articles",
    id: "qK3w0ogzWz",
    description: "Empty state when article search matches nothing",
  },
  lastPushFailed: {
    defaultMessage: "Last push failed",
    id: "up1vZRzlH6",
    description: "Hint that the previous Zendesk push for this article failed",
  },
  cancelDocumentSelection: {
    defaultMessage: "Cancel",
    id: "EBMuI4ZihM",
    description: "Cancel the Zendesk article picker",
  },
  pushSelectedDocuments: {
    defaultMessage: "Push {count, plural, one {# item} other {# items}}",
    id: "Mjhk3nDq4m",
    description:
      "Confirm saving the translations of the selected articles, sections and categories in Zendesk",
  },
});
