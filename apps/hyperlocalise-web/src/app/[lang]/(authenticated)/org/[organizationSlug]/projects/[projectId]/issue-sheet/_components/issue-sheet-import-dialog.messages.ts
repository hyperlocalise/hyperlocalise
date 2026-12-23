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
    defaultMessage: "Import issues",
    id: "1fzjoEGRB4",
    description: "Title of the Queries import dialog",
  },
  description: {
    defaultMessage:
      "Upload a spreadsheet export, map columns to Queries fields, preview the result, then import.",
    id: "r7n1+etxph",
    description: "Description of the Issue Sheet CSV import dialog",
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
  previewRowsBadge: {
    defaultMessage: "{count, plural, one {# preview row} other {# preview rows}}",
    id: "yo+P/XqnRS",
    description: "Badge showing how many preview rows are shown while mapping",
  },
  csvColumnHeader: {
    defaultMessage: "Column",
    id: "kbwuSrf5q5",
    description: "Table header for the source column name in the mapping step",
  },
  mapsToHeader: {
    defaultMessage: "Maps to",
    id: "l50K3EMdhi",
    description: "Table header for the target field mapping in the import dialog",
  },
  sampleHeader: {
    defaultMessage: "Sample",
    id: "Fm0jcJBPFw",
    description: "Table header for sample CSV values in the mapping step",
  },
  chooseMapping: {
    defaultMessage: "Choose mapping",
    id: "UpaZ1YNWPu",
    description: "Placeholder for the CSV column mapping select",
  },
  mappingFor: {
    defaultMessage: "Mapping for {column}",
    id: "qSqB+TUONA",
    description: "Accessible name of the select that maps one CSV column to an issue field",
  },
  columnTypePlaceholder: {
    defaultMessage: "Column type",
    id: "F4De2ityOJ",
    description: "Placeholder for the new column type select during CSV import",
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
    defaultMessage: "Locale",
    id: "ehBAg1ZBrW",
    description: "System field mapping label for target locale",
  },
  systemFieldSourcePath: {
    defaultMessage: "Source path",
    id: "Q0EogeA8A+",
    description: "System field mapping label for source path",
  },
  systemFieldSegmentId: {
    defaultMessage: "Segment ID",
    id: "ApamhQbkDH",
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
  toImportBadge: {
    defaultMessage: "{count} to import",
    id: "DTZcGNPK0v",
    description: "Badge showing how many issues will be created by the import",
  },
  duplicatesSkippedBadge: {
    defaultMessage: "{count, plural, one {# duplicate skipped} other {# duplicates skipped}}",
    id: "vaLxfl3AcE",
    description: "Badge showing how many duplicate rows will be skipped",
  },
  invalidSkippedBadge: {
    defaultMessage: "{count} invalid skipped",
    id: "UA3ioLbPld",
    description: "Badge showing how many invalid rows will be skipped",
  },
  newColumns: {
    defaultMessage: "New columns: {columns}",
    id: "B4Gf1Duzbc",
    description: "Lists new Issue Sheet columns that will be created by the import",
  },
  warningsTitle: {
    defaultMessage: "Warnings",
    id: "iuBZTCJ+YX",
    description: "Heading for import preview warnings",
  },
  errorsTitle: {
    defaultMessage: "Errors",
    id: "WAtboHlCdj",
    description: "Heading for import preview errors",
  },
  rowMessage: {
    defaultMessage: "Row {row}: {message}",
    id: "+VZ90aAk+9",
    description: "Import warning or error line with a CSV row number",
  },
  importSummaryCreated: {
    defaultMessage: "{count, plural, one {Imported # issue.} other {Imported # issues.}}",
    id: "lrK4pC9l8o",
    description: "Created-count sentence in the Issue Sheet CSV import success summary",
  },
  importSummaryDuplicates: {
    defaultMessage: "{count, plural, one {Skipped # duplicate} other {Skipped # duplicates}}",
    id: "L3GKZlsWdz",
    description: "Duplicate-skip sentence in the Issue Sheet CSV import success summary",
  },
  importSummaryInvalid: {
    defaultMessage: "{count, plural, one {and # invalid row.} other {and # invalid rows.}}",
    id: "MxRBhpGKS4",
    description: "Invalid-skip sentence in the Issue Sheet CSV import success summary",
  },
  close: {
    defaultMessage: "Close",
    id: "bfKQmDUNTz",
    description: "Button to close the Issue Sheet import dialog",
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
  importIssues: {
    defaultMessage: "{count, plural, one {Import # issue} other {Import # issues}}",
    id: "RdktJbaSwg",
    description: "Button to confirm importing issues from CSV",
  },
  done: {
    defaultMessage: "Done",
    id: "UWtBPjqoSn",
    description: "Button to close the Issue Sheet import dialog after success",
  },
  uploadFileRequired: {
    defaultMessage: "Upload a CSV, XLS, or XLSX file",
    id: "WPwGMykiJy",
    description: "Toast when the selected Queries import file is not a supported spreadsheet",
  },
  parseFileFailed: {
    defaultMessage: "Could not parse the spreadsheet",
    id: "jU5YqZST56",
    description: "Fallback toast when Queries spreadsheet parsing fails",
  },
  importFailed: {
    defaultMessage: "Import failed",
    id: "rBC3hmwUDA",
    description: "Fallback toast when Issue Sheet CSV import fails",
  },
  importSuccess: {
    defaultMessage: "{count, plural, one {Imported # issue} other {Imported # issues}}",
    id: "0WhMJRn0yU",
    description: "Toast when Issue Sheet CSV import completes successfully",
  },
});
