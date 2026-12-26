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

export const contentEditorExportDialogMessages = defineMessages({
  title: {
    defaultMessage: "Download filtered view",
    id: "YNEVk3jydD",
    description: "Title of the Content Editor filtered export dialog",
  },
  description: {
    defaultMessage: "Exports the strings that match the current filter: {filter}.",
    id: "6InUvYkWGX",
    description: "Description of the Content Editor filtered export dialog",
  },
  formatLabel: {
    defaultMessage: "File format",
    id: "CIDv8dNyhc",
    description: "Label for the export format choices in the filtered export dialog",
  },
  download: {
    defaultMessage: "Download",
    id: "RcXQkSHSjo",
    description: "Starts the filtered export download",
  },
  stringsLabel: {
    defaultMessage: "Strings",
    id: "bprAfaTtBa",
    description: "Label of the row that names the filter whose strings are exported",
  },
  importAgain: {
    defaultMessage: "You can import the file again after you change it.",
    id: "PeNvhz0qMj",
    description: "Beside the buttons of the export dialog: every format can be imported again",
  },
  csvNote: {
    defaultMessage: "Plain table with one string per row",
    id: "I0gyeyiHUk",
    description: "Explains the CSV export format",
  },
  docxNote: {
    defaultMessage: "Opens in Word",
    id: "im5uf4vtTo",
    description: "Explains the DOCX export format",
  },
  tmxNote: {
    defaultMessage: "For translation memories",
    id: "jN+dvzZW7a",
    description: "Explains the TMX export format",
  },
  xlfNote: {
    defaultMessage: "The same as XLIFF, for tools that need the ending .xlf",
    id: "tBPTmooGs3",
    description: "Explains the XLF export format",
  },
  xliffNote: {
    defaultMessage: "XLIFF 1.2, for translation tools",
    id: "fxOxTycpVG",
    description: "Explains the XLIFF export format",
  },
  xlsxNote: {
    defaultMessage: "Opens in Excel",
    id: "2/mBHgQH21",
    description: "Explains the XLSX export format",
  },
});
