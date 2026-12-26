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

export const issueSheetImportDialogMessages = defineMessages({
  title: {
    defaultMessage: "Import queries",
    id: "Ydrdi/1TDW",
    description: "Title of the dialog that imports queries from a spreadsheet",
  },
  previewTitle: {
    defaultMessage: "Preview import",
    id: "tTKZzd4ml2",
    description: "Title of the query import dialog while it shows what the import will do",
  },
  doneTitle: {
    defaultMessage: "Queries imported",
    id: "SK1ucwNtPb",
    description: "Title of the query import dialog once the import finished",
  },
  description: {
    defaultMessage:
      "Choose a spreadsheet, choose what each column becomes, preview the result, then import.",
    id: "Qeyzg/HQ01",
    description: "Read out to screen readers when the query import dialog opens",
  },
  fileSummary: {
    defaultMessage: "{columns}, {rows}",
    id: "YiUSU1OVCo",
    description:
      "Below the name of the chosen spreadsheet. {columns} is for example 7 columns, {rows} is for example 120 rows",
  },
  titleMissing: {
    defaultMessage: "Choose which column is the title",
    id: "ig5vUMOWpL",
    description:
      "Beside the disabled Preview import button, when no column of the file is set to become the title of the queries",
  },
  sample: {
    defaultMessage: "Example: {sample}",
    id: "lEkD13tnhJ",
    description: "Below a column of the spreadsheet: the first value in it",
  },
  chooseMapping: {
    defaultMessage: "Choose a field",
    id: "92nTap1C2C",
    description: "Shown while a column of the spreadsheet has no field yet",
  },
  mappingFor: {
    defaultMessage: "{column} becomes",
    id: "SOADnzFvCN",
    description:
      "Accessible name of the menu that says what a column of the spreadsheet becomes, read before the chosen field, such as Summary becomes: Title",
  },
  searchMapping: {
    defaultMessage: "Find a field…",
    id: "wL+OEw/l65",
    description: "Placeholder of the search field above the fields a column can become",
  },
  fieldsHeading: {
    defaultMessage: "Fields",
    id: "FWQNaq3CKV",
    description: "Heading above the fields that every query has, such as Title and Status",
  },
  ownColumnsHeading: {
    defaultMessage: "Columns of this project",
    id: "GyuayBWVz0",
    description: "Heading above the columns that this project added to its queries",
  },
  toImportBadge: {
    defaultMessage:
      "{count, plural, =0 {Nothing to import} one {# query to import} other {# queries to import}}",
    id: "09yRd/Krwc",
    description: "Import preview: how many queries the import will add",
  },
  invalidSkippedBadge: {
    defaultMessage:
      "{count, plural, one {# row can't be imported} other {# rows can't be imported}}",
    id: "vv8Qk3YeWg",
    description: "Import preview and result: how many rows are left out because of an error",
  },
  warningsTitle: {
    defaultMessage: "Rows with a changed value",
    id: "vhQBDwdsDP",
    description:
      "Heading above rows that are imported although a value had to change, such as an unknown type",
  },
  moreRows: {
    defaultMessage: "{count, plural, one {and # more} other {and # more}}",
    id: "aETfzS7hAL",
    description: "Ends a long list of rows with a problem: how many are not listed",
  },
  importIssues: {
    defaultMessage: "{count, plural, =0 {Import} one {Import # query} other {Import # queries}}",
    id: "jWfmEH1LV9",
    description: "Button that imports the queries shown in the preview",
  },
  importSuccess: {
    defaultMessage: "{count, plural, one {Imported # query} other {Imported # queries}}",
    id: "1iAlVj3Tz/",
    description: "Import result: how many queries were added",
  },
  uploadFileRequired: {
    defaultMessage: "This file type can't be imported. Choose a CSV, XLS or XLSX file.",
    id: "HraExpHd3M",
    description: "Error when the chosen file is not a spreadsheet of the right type",
  },
  fileTooLarge: {
    defaultMessage: "The file is too large. It can have up to 2,000 rows and 2 MB.",
    id: "b5C5AfWLZH",
    description: "Error when the chosen spreadsheet has too many rows or is too large",
  },
  parseFileFailed: {
    defaultMessage:
      "Couldn't read the spreadsheet. Check that it has a row of column names and no unclosed quotes.",
    id: "VOf/e6nlfF",
    description: "Error when the chosen spreadsheet could not be read",
  },
  importFailed: {
    defaultMessage: "Couldn't import the queries",
    id: "f/Ou28IUOR",
    description: "Title of the notice when the preview or the import of queries failed",
  },
  fileLimits: {
    defaultMessage: "CSV, XLS, or XLSX up to 2 MB and 2,000 rows",
    id: "niov1t8GR9",
    description: "Helper text describing Queries import size and row limits",
  },
  columnsBadge: {
    defaultMessage: "{count, plural, one {# column} other {# columns}}",
    id: "lQbYw/xcBg",
    description: "Badge showing how many CSV columns were detected",
  },
  columnTypeFor: {
    defaultMessage: "Column type for {column}",
    id: "3Sww2tyW+J",
    description:
      "Accessible name of the select that sets the type of a new issue column made from a CSV column",
  },
  skipMapping: {
    defaultMessage: "Skip",
    id: "c6U0JK/OgK",
    description: "Mapping option to skip a CSV column during import",
  },
  createMapping: {
    defaultMessage: "Create: {label}",
    id: "MQK2DQjTRa",
    description: "Mapping option to create a new Issue Sheet column from a CSV header",
  },
  systemFieldTitle: {
    defaultMessage: "Title",
    id: "fN0HtiBs3L",
    description: "System field mapping label for issue title",
  },
  systemFieldDescription: {
    defaultMessage: "Description",
    id: "kAj/pNbn2C",
    description: "System field mapping label for issue description",
  },
  systemFieldStatus: {
    defaultMessage: "Status",
    id: "QhAV2nb4PW",
    description: "System field mapping label for issue status",
  },
  systemFieldType: {
    defaultMessage: "Type",
    id: "BvipsKvoDg",
    description: "System field mapping label for issue type",
  },
  systemFieldLocale: {
    defaultMessage: "Language",
    id: "4n4leAKwIh",
    description: "System field mapping label for target locale",
  },
  systemFieldSourcePath: {
    defaultMessage: "Source path",
    id: "Q0EogeA8A+",
    description: "System field mapping label for source path",
  },
  systemFieldSegmentId: {
    defaultMessage: "String ID",
    id: "uUqqDnF4Ql",
    description: "System field mapping label for segment ID",
  },
  systemFieldExternalId: {
    defaultMessage: "External ID",
    id: "wsTBhVto6A",
    description: "System field mapping label for external reference",
  },
  systemFieldLinkUrl: {
    defaultMessage: "Link URL",
    id: "sbs/6w0fyz",
    description: "System field mapping label for link URL",
  },
  systemFieldAssignee: {
    defaultMessage: "Assignee",
    id: "4LIUIf2s6l",
    description: "System field mapping label for assignee",
  },
  rowsBadge: {
    defaultMessage: "{count, plural, one {# row} other {# rows}}",
    id: "/yfPsKxcdM",
    description: "Badge showing total CSV rows in the import preview",
  },
  duplicatesSkippedBadge: {
    defaultMessage: "{count, plural, one {# duplicate skipped} other {# duplicates skipped}}",
    id: "vaLxfl3AcE",
    description: "Badge showing how many duplicate rows will be skipped",
  },
  newColumns: {
    defaultMessage: "New columns: {columns}",
    id: "B4Gf1Duzbc",
    description: "Lists new Issue Sheet columns that will be created by the import",
  },
  rowMessage: {
    defaultMessage: "Row {row}: {message}",
    id: "+VZ90aAk+9",
    description: "Import warning or error line with a CSV row number",
  },
  back: {
    defaultMessage: "Back",
    id: "nOxKk6N2iw",
    description: "Button to go to the previous step in the Issue Sheet import dialog",
  },
  previewImport: {
    defaultMessage: "Preview import",
    id: "5FDuQWvCGc",
    description: "Button to dry-run the Issue Sheet CSV import",
  },
  done: {
    defaultMessage: "Done",
    id: "UWtBPjqoSn",
    description: "Button to close the Issue Sheet import dialog after success",
  },
});
