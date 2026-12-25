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

export const contentEditorDocumentPaneMessages = defineMessages({
  viewCode: {
    defaultMessage: "View code",
    id: "dTNsUTceB4",
    description: "Document editor: switches to raw Markdown",
  },
  viewDocument: {
    defaultMessage: "View document",
    id: "2D+3BSxBcl",
    description: "Document editor: switches from raw Markdown back to the page view",
  },
  codeAria: {
    defaultMessage: "Document source",
    id: "q7SCM1n6xp",
    description: "Document editor: raw Markdown text area label",
  },
  parseFallback: {
    defaultMessage:
      "The page view can't keep this file as written, so it opened as code to avoid changing it.",
    id: "HnpxT9SEMg",
    description:
      "Document editor: banner when parse/serialize would change the file, so it falls back to raw source",
  },
  saveAbandoned: {
    defaultMessage: "Couldn't save this document. Reopen it to try again.",
    id: "puXhn8m3lV",
    description: "Document editor: toast when a save started by leaving the file fails",
  },
  reviewPendingSuggestions: {
    defaultMessage:
      "Accept or reject translation drafts before review. They are not in the saved file yet.",
    id: "AASd53A8wJ",
    description: "Document editor: warning that unaccepted AI drafts block review",
  },
  conceptAdded: {
    defaultMessage: "Concept added to the glossary",
    id: "j/nrjfkOUz",
    description: "Document editor: toast after a selected term was added to the team's glossary",
  },
  shortcutHint: {
    defaultMessage: "{shortcut} to toggle",
    id: "xTxrHZIjDK",
    description: "Document editor: keyboard shortcut hint",
  },
  documentDetails: {
    defaultMessage: "Details",
    id: "DuOVHqu/z3",
    description: "Toggle document metadata",
  },
  targetUntranslatedHint: {
    defaultMessage:
      "No translated file yet, so this shows the source text as a starting point. Edit and save before approving.",
    id: "vgzH++XN6b",
    description:
      "Banner when a plain-text file has no translated target and the source text is prefilled",
  },
  documentLoadFailed: {
    defaultMessage: "Couldn't load the translated file",
    id: "WSz0hzjL5c",
    description: "Error when CAT document viewer fails to fetch an existing target file",
  },
  documentEditorAria: {
    defaultMessage: "Translated document",
    id: "ooqPdhd9NW",
    description:
      "Accessible label for the raw Markdown/MDX document editor in Content Editor File view",
  },
});
