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

export const exportFieldsMessages = defineMessages({
  exportFormatLabel: {
    defaultMessage: "File format",
    id: "YKjwh2TMfB",
    description: "Label for translation memory export format selection",
  },
  exportFormatTmx: {
    defaultMessage: "TMX",
    id: "4KanasHCcU",
    description: "Translation memory export format option for TMX",
  },
  exportFormatCsv: {
    defaultMessage: "CSV",
    id: "W8ahbI8++r",
    description: "Translation memory export format option for CSV",
  },
  exportMetadataNone: {
    defaultMessage: "Text only",
    id: "xRmb2SnpJ4",
    description:
      "Shown when a translation memory export includes no keys, context, author or dates",
  },
  exportFormatXliff: {
    defaultMessage: "XLIFF",
    id: "jlCRR6mPZH",
    description: "Translation memory export format option for XLIFF 2.0",
  },
  exportFormatXlsx: {
    defaultMessage: "XLSX",
    id: "awa08mkmmv",
    description: "Translation memory export format option for Excel workbooks",
  },
  exportFormatTmxNote: {
    defaultMessage: "Works with most translation tools. Match scores are not included.",
    id: "VMD+e9uHUh",
    description: "Explains the TMX translation memory export format",
  },
  exportFormatXliffNote: {
    defaultMessage: "XLIFF 2.0. Each file holds one language pair.",
    id: "sKfCmRrNDP",
    description: "Explains why an XLIFF translation memory export needs a locale pair",
  },
  exportFormatXlsxNote: {
    defaultMessage: "Opens in Excel. Entries longer than 32,767 characters need another format.",
    id: "x1iWONjnW2",
    description: "Explains the limit of the XLSX translation memory export format",
  },
  exportFormatCsvNote: {
    defaultMessage: "Plain table with one entry per row.",
    id: "pm5qmqrzLx",
    description: "Explains the CSV translation memory export format",
  },
  exportMetadataLabel: {
    defaultMessage: "Include",
    id: "Upbpj0liF4",
    description: "Label for choosing which optional fields a translation memory export includes",
  },
  exportMetadataKeys: {
    defaultMessage: "Keys",
    id: "wDqbr0tXTn",
    description: "Export option: include string keys and entry identifiers",
  },
  exportMetadataContext: {
    defaultMessage: "Context",
    id: "YwHRQ3fdNg",
    description: "Export option: include the context of each translation memory entry",
  },
  exportMetadataProject: {
    defaultMessage: "Project",
    id: "qp8FIuUd8c",
    description: "Export option: include the project each translation memory entry came from",
  },
  exportMetadataAuthor: {
    defaultMessage: "Author",
    id: "gsq5jHCYwj",
    description:
      "Export option: include who created and last changed each translation memory entry",
  },
  exportMetadataDates: {
    defaultMessage: "Dates",
    id: "FEemp+cKRp",
    description:
      "Export option: include when each translation memory entry was created and last changed",
  },
  exportMetadataIdentityNote: {
    defaultMessage:
      "Without keys and context, importing this file again can add duplicate entries.",
    id: "JkeZ8jQZmi",
    description:
      "Warning in the translation memory export dialog when keys or context are left out",
  },
});
