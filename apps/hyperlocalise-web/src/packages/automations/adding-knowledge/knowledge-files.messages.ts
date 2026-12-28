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

export const knowledgeFilesMessages = defineMessages({
  knowledgeFilesSaveFirst: {
    defaultMessage: "Save this automation to upload knowledge files.",
    id: "DTZnyqDXIb",
    description: "Hint shown before knowledge files can be uploaded",
  },
  knowledgeFilesCount: {
    defaultMessage: "{count, number} of {max, number} files",
    id: "+4aC40FyTC",
    description: "Count of uploaded knowledge files versus the maximum",
  },
  uploadKnowledgeFile: {
    defaultMessage: "Upload file",
    id: "UN02t1d3TY",
    description: "Button to upload a knowledge file for an automation",
  },
  knowledgeFilesEmpty: {
    defaultMessage: "No files yet. PDF, Word, markdown, CSV, JSON, and text are supported.",
    id: "KkhTTpy6pl",
    description: "Empty state for automation knowledge files",
  },
  knowledgeFilesLoadError: {
    defaultMessage: "Couldn't load knowledge files.",
    id: "lScaFQPgBG",
    description: "Error when knowledge files fail to load",
  },
  knowledgeFileUploadError: {
    defaultMessage: "Couldn't upload that file.",
    id: "Y2Vb5VhngB",
    description: "Toast when knowledge file upload fails",
  },
  knowledgeFileTooLarge: {
    defaultMessage: "Knowledge files must be 25 MB or smaller.",
    id: "Hl4y/YDhod",
    description: "Toast when a knowledge file exceeds the size limit",
  },
  knowledgeFileUnsupported: {
    defaultMessage: "Upload a PDF, Word, markdown, CSV, JSON, or text file.",
    id: "PCzjD32TSl",
    description: "Toast when a knowledge file type is not supported",
  },
  knowledgeFileLimitReached: {
    defaultMessage: "This automation already has the maximum number of knowledge files.",
    id: "M0cRkUTb0F",
    description: "Toast when the knowledge file count limit is reached",
  },
  knowledgeFileDeleteError: {
    defaultMessage: "Couldn't remove that file.",
    id: "9LHuZzcjZw",
    description: "Toast when deleting a knowledge file fails",
  },
  removeKnowledgeFile: {
    defaultMessage: "Remove {filename}",
    id: "E+sPOppKGh",
    description: "Accessible label to delete one knowledge file",
  },
  knowledgeFileExtracted: {
    defaultMessage: "{count, plural, one {# character extracted} other {# characters extracted}}",
    id: "V19VqiDxE3",
    description: "Extracted text size for a knowledge file",
  },
  knowledgeFileNoText: {
    defaultMessage: "No searchable text extracted",
    id: "WeepzsmrE/",
    description: "Shown when a knowledge file has no extracted text",
  },
});
