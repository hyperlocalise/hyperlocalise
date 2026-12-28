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

export const contentEditorFileViewMessages = defineMessages({
  compareOriginal: {
    defaultMessage: "Compare original",
    id: "PDhvQYumrb",
    description: "Show original document alongside translation",
  },
  closeComparison: {
    defaultMessage: "Close comparison",
    id: "kF7pSDBwvM",
    description: "Hide original document",
  },
  editCode: {
    defaultMessage: "Edit code",
    id: "AR/dTo8a7G",
    description: "Open lossless MDX code editor",
  },
  previewDocument: {
    defaultMessage: "Preview",
    id: "NWFVWNQUvP",
    description: "Show formatted MDX preview",
  },
  documentSaved: {
    defaultMessage: "Saved",
    id: "gUKW7EFmrx",
    description: "Document save status",
  },
  documentUnsaved: {
    defaultMessage: "Unsaved changes",
    id: "rGLAOwkIrN",
    description: "Document has unsaved edits",
  },
  documentSaving: {
    defaultMessage: "Saving…",
    id: "hPWS0NM0rZ",
    description: "Document save in progress",
  },
  documentSaveFailed: {
    defaultMessage: "Couldn't save. Your edits are still here. Try again.",
    id: "4udhUfp71o",
    description: "Document save failure",
  },
  documentActions: {
    defaultMessage: "File actions",
    id: "zJSyjlltSO",
    description: "Supplementary document actions menu",
  },
  uploadFile: {
    defaultMessage: "Upload translated file",
    id: "NglzlEjVxr",
    description: "Button to upload a replacement translated file in CAT File view",
  },
  approve: {
    defaultMessage: "Approve",
    id: "NXryL5pUgk",
    description: "Primary action to approve the translated file in CAT File view",
  },
  documentFrontmatter: {
    defaultMessage: "Document properties",
    id: "IBYpVWNrJA",
    description:
      "Heading for YAML metadata fields at the top of a Markdown/MDX document in CAT file view",
  },
  documentBody: {
    defaultMessage: "Body",
    id: "90JdQQe9zz",
    description: "Heading for the Markdown/MDX body editor in CAT document view",
  },
  previousFileAria: {
    defaultMessage: "Previous file",
    id: "tUQYErY0nj",
    description: "Accessible label for previous-file navigation in CAT File view",
  },
  nextFileAria: {
    defaultMessage: "Next file",
    id: "ShnGyATeRG",
    description: "Accessible label for next-file navigation in CAT File view",
  },
  showSource: {
    defaultMessage: "Show source",
    id: "PugY2uNCND",
    description: "Button to show the source file pane in CAT File view",
  },
  showTranslated: {
    defaultMessage: "Show translation",
    id: "k9P5nokKmH",
    description:
      "Button that switches the file pane from the source file back to the translated one",
  },
  hideSource: {
    defaultMessage: "Hide source",
    id: "hGlGhqryiM",
    description: "Button to hide the source file pane in CAT File view",
  },
  showSourceAria: {
    defaultMessage: "Show source file",
    id: "VFeDyBNEpt",
    description: "Accessible label for showing the source pane in CAT File view",
  },
  hideSourceAria: {
    defaultMessage: "Hide source file",
    id: "U2RIqLyDQ1",
    description: "Accessible label for hiding the source pane in CAT File view",
  },
});
