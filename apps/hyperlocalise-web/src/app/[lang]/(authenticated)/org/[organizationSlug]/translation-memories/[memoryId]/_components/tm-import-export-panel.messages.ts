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

export const tmImportExportPanelMessages = defineMessages({
  import: {
    defaultMessage: "Import",
    id: "Z3fCUPrSEf",
    description: "Button to import translation memory entries from a CSV or TMX file",
  },
  importDialogTitle: {
    defaultMessage: "Import translation memory",
    id: "mkH7b+PHw3",
    description: "Title for the translation memory file picker dialog",
  },
  importDialogDescription: {
    defaultMessage:
      "Upload a TMX, XLIFF, XLSX, or CSV file. You choose its languages and review the changes before anything is saved.",
    id: "ZEusGLyUAP",
    description: "Description for the translation memory file picker dialog",
  },
  importNote: {
    defaultMessage: "You review the changes before anything is saved.",
    id: "xgpd25JYed",
    description: "Beside the button of the translation memory import dialog",
  },
  importCancel: {
    defaultMessage: "Cancel",
    id: "jnP0t1agcq",
    description: "Closes the translation memory import dialog without a file",
  },
  importFormats: {
    defaultMessage: "TMX, XLIFF, XLSX, or CSV · up to {maxMegabytes, number} MB",
    id: "aH1cvHrqut",
    description: "Accepted translation memory import formats",
  },
  preparingImport: {
    defaultMessage: "Uploading the file and starting the import...",
    id: "3/ebdpqqmW",
    description: "Status while a translation memory import file uploads and queues processing",
  },
  uploadFailed: {
    defaultMessage: "Couldn't upload the import file",
    id: "J59h4ha0CO",
    description: "Fallback error when a translation memory import file upload fails",
  },
  exportTmx: {
    defaultMessage: "Export",
    id: "wJpMrv20rr",
    description: "Button to open translation memory export options",
  },
  exportTitle: {
    defaultMessage: "Export translation memory",
    id: "NiKahdIm+v",
    description: "Title for the translation memory TMX export dialog",
  },
  exportDescription: {
    defaultMessage:
      "Download the full memory, or limit the file to one source and target locale pair. Choose a file format and the details to include.",
    id: "wUp2mLTEgt",
    description: "Description for the translation memory export dialog",
  },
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
  exportDownload: {
    defaultMessage: "Download",
    id: "loEDrbkn4I",
    description: "Button that exports a translation memory with the options that are chosen",
  },
  exportLocalesLabel: {
    defaultMessage: "Locales",
    id: "YBOzh0TdC2",
    description: "Label for the locales a translation memory export includes: all, or one pair",
  },
  exportLocalesAll: {
    defaultMessage: "All locales",
    id: "YfLWKsvJ/2",
    description: "Export option: include every locale of the translation memory",
  },
  exportLocalesTo: {
    defaultMessage: "to",
    id: "AQn6Sd7JW0",
    description:
      "Stands between the source locale and the target locale of an export, as in English to French",
  },
  exportMetadataNone: {
    defaultMessage: "Text only",
    id: "xRmb2SnpJ4",
    description:
      "Shown when a translation memory export includes no keys, context, author or dates",
  },
  sourceLocaleLabel: {
    defaultMessage: "Source locale",
    id: "E5FKq7Jvuw",
    description: "Label for the optional TMX export source locale",
  },
  targetLocaleLabel: {
    defaultMessage: "Target locale",
    id: "0d2hyvxzDu",
    description: "Label for the optional TMX export target locale",
  },
  importFileTooLarge: {
    defaultMessage:
      "This file is larger than the {maxMegabytes, number} MB import limit. Split it into smaller files.",
    id: "0g6Vyo6cdS",
    description: "Error when a translation memory import file exceeds the documented size limit",
  },
  unsupportedImportFormat: {
    defaultMessage: "Choose a TMX, XLIFF, XLSX, or CSV file.",
    id: "7bt2SI/x77",
    description: "Error when a translation memory import file is not a supported format",
  },
  importFailed: {
    defaultMessage: "Couldn't import entries",
    id: "d92RWjt0M1",
    description: "Fallback error when translation memory import fails",
  },
  exportFailed: {
    defaultMessage: "Couldn't export the translation memory",
    id: "wEgzPUTkQH",
    description: "Fallback error when translation memory export fails",
  },
  importReviewStatusLabel: {
    defaultMessage: "Imported entries",
    id: "g30eXQrWJQ",
    description: "Label for choosing the review status translation memory import gives new entries",
  },
  importReviewStatusPending: {
    defaultMessage: "Need review",
    id: "22y8hufwew",
    description: "Import option: imported translation memory entries wait for review",
  },
  importReviewStatusApproved: {
    defaultMessage: "Approved",
    id: "NdqFRvhEpU",
    description: "Import option: imported translation memory entries are approved",
  },
  importConflictModeLabel: {
    defaultMessage: "When an entry already exists",
    id: "kKwbvRCuTC",
    description:
      "Label for choosing what a translation memory import does with entries whose source already exists",
  },
  importConflictModeAdd: {
    defaultMessage: "Keep existing",
    id: "gmtfWMalbi",
    description:
      "Import option: skip file units whose source already has a translation memory entry",
  },
  importConflictModeOverwrite: {
    defaultMessage: "Overwrite",
    id: "JcKI+VZHx5",
    description:
      "Import option: replace existing translation memory entries with the file's translations",
  },
  exportReviewStatusLabel: {
    defaultMessage: "Entries",
    id: "eDsiCWv81q",
    description: "Label for choosing which review statuses a translation memory export includes",
  },
  exportReviewStatusApproved: {
    defaultMessage: "Approved only",
    id: "FhXtHoxazd",
    description: "Export option: include only approved translation memory entries",
  },
  exportReviewStatusAll: {
    defaultMessage: "All, with status",
    id: "qOJ6NsW/tv",
    description:
      "Export option: include entries of every review status and record each status in the file",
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
    defaultMessage: "XLIFF 2.0. Each file holds one locale pair.",
    id: "Yff52nZeQj",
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
  exportEstimate: {
    defaultMessage: "About {count, plural, one {# entry} other {# entries}}",
    id: "29/LHoYW6p",
    description: "Estimated size of a translation memory export with the options that are chosen",
  },
  exportEstimateLoading: {
    defaultMessage: "Counting entries...",
    id: "E8S6gbcNrb",
    description: "Status while the translation memory export dialog counts entries",
  },
  exportEstimateFailed: {
    defaultMessage: "The entry count is not available. You can still export.",
    id: "OkPsHwY0TV",
    description: "Shown when the translation memory export dialog cannot count entries",
  },
});
