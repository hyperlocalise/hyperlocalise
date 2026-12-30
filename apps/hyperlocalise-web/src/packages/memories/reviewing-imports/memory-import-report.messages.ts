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

export const memoryImportReportMessages = defineMessages({
  title: {
    defaultMessage: "Import report",
    id: "WgTwa4eiEE",
    description: "Translation memory import report page title",
  },
  exportTitle: {
    defaultMessage: "Export report",
    id: "QsPTtPId+V",
    description: "Translation memory export report page title",
  },
  loading: {
    defaultMessage: "Loading import report",
    id: "gq7HYMcSL2",
    description: "Accessible label while an import report loads",
  },
  unavailableTitle: {
    defaultMessage: "Import report unavailable",
    id: "N93OTeCH/5",
    description: "Title for a missing or unauthorized import report",
  },
  unavailableDescription: {
    defaultMessage: "This report does not exist, or you do not have access to it.",
    id: "HvVXRZQQIf",
    description: "Missing or unauthorized import report explanation",
  },
  errorTitle: {
    defaultMessage: "Couldn't load the import report",
    id: "mVZrLbbwZQ",
    description: "Retryable import report error title",
  },
  errorDescription: {
    defaultMessage: "Try again to load the report.",
    id: "zpDcqHTr7W",
    description: "Retryable import report error explanation",
  },
  download: {
    defaultMessage: "Download JSON report",
    id: "DpujlokITJ",
    description: "Download a machine-readable import report",
  },
  downloadExport: {
    defaultMessage: "Download export",
    id: "pJ6fZYMSIA",
    description: "Download a completed translation memory export",
  },
  downloadFailed: {
    defaultMessage: "Couldn't download the file",
    id: "b3XuaIzMN3",
    description: "Translation memory export download error",
  },
  affectedEntries: {
    defaultMessage: "View affected entries",
    id: "pZzJNiijOV",
    description: "View entries affected by this import",
  },
  importEntries: {
    defaultMessage: "Import entries",
    id: "cu5vz2inFd",
    description: "Primary action to apply a completed translation memory import preview",
  },
  previewReadyBanner: {
    defaultMessage:
      "Nothing is saved yet. Import the entries to add them to this translation memory.",
    id: "fmKwtexyfm",
    description: "Prompt to confirm a translation memory import after preview completes",
  },
  failedNextStep: {
    defaultMessage: "No entries were imported. Correct the file, then import it again.",
    id: "yG7hDYM589",
    description: "Next steps after a translation memory import fails",
  },
  partialNextStep: {
    defaultMessage: "Some entries were skipped or failed. The JSON report has every one.",
    id: "wW5znowUB3",
    description: "Next steps after a partially successful translation memory import",
  },
  importEntriesFailed: {
    defaultMessage: "Couldn't queue the import.",
    id: "+dYxumBf2P",
    description: "Error when confirming a translation memory import from preview",
  },
  results: {
    defaultMessage: "Results",
    id: "Qcms/Q8NFk",
    description: "Import report counts heading",
  },
  diagnostics: {
    defaultMessage: "Notes about the file",
    id: "VoEtiIw4GD",
    description:
      "Heading of the errors and warnings that came up while a translation memory file was read",
  },
  sampleEntries: {
    defaultMessage: "Sample entries",
    id: "Khosn9vbdG",
    description: "Heading for representative translations on a completed import report",
  },
  translationMemory: {
    defaultMessage: "TM",
    id: "Xb50swTTqn",
    description: "Translation memory field label",
  },
  actor: {
    defaultMessage: "Imported by",
    id: "stUnm5XNi2",
    description: "Import actor field label",
  },
  exportedBy: {
    defaultMessage: "Exported by",
    id: "BDtiDDe7/E",
    description: "Export actor field label",
  },
  started: {
    defaultMessage: "Started",
    id: "prQSkX6K0N",
    description: "Import start time field label",
  },
  completedAt: {
    defaultMessage: "Completed",
    id: "Edsl8Xaam8",
    description: "Import completion time field label",
  },
  sourceLanguage: {
    defaultMessage: "Source language",
    id: "RXosJyALg4",
    description: "The source language that an imported TMX file names",
  },
  unknown: {
    defaultMessage: "Unavailable",
    id: "Sn0MLFFmg1",
    description: "Fallback for unavailable import metadata",
  },
  systemActor: {
    defaultMessage: "System",
    id: "pPyFwoj/go",
    description: "Fallback import actor",
  },
  uploadPending: {
    defaultMessage: "Upload pending",
    id: "h+UBaWw3mM",
    description: "Pending translation memory import upload status",
  },
  queued: {
    defaultMessage: "Queued",
    id: "/9rdVrlT2+",
    description: "Queued translation memory import status",
  },
  previewCompleted: {
    defaultMessage: "Preview ready",
    id: "Wa3kCtjTDm",
    description: "Legacy translation memory import preview status (read-only)",
  },
  running: {
    defaultMessage: "Running",
    id: "F/lm8Q5OV6",
    description: "Running import status",
  },
  completed: {
    defaultMessage: "Completed",
    id: "xwmd6KI0M4",
    description: "Completed import status",
  },
  partiallySuccessful: {
    defaultMessage: "Partially successful",
    id: "rvJbNb+B4a",
    description: "Partially successful import status",
  },
  failed: {
    defaultMessage: "Failed",
    id: "B7F4I10QjV",
    description: "Failed import status",
  },
  totalRead: {
    defaultMessage: "Units read",
    id: "9fd2S51TS6",
    description: "Import units read count",
  },
  created: {
    defaultMessage: "Created",
    id: "FXDqvAOc70",
    description: "Import created count",
  },
  updated: {
    defaultMessage: "Updated",
    id: "eu41qAod0a",
    description: "Import updated count",
  },
  variants: {
    defaultMessage: "Variants",
    id: "D/bMrb96o1",
    description: "Import variants count",
  },
  skipped: {
    defaultMessage: "Skipped",
    id: "X2g46WENkC",
    description: "Import skipped count",
  },
  warnings: {
    defaultMessage: "Warnings",
    id: "JZBASZ6jBY",
    description: "Import warning count",
  },
  failedCount: {
    defaultMessage: "Failed",
    id: "2FJ39S/f6p",
    description: "Import failed count",
  },
  entriesExported: {
    defaultMessage: "Entries exported",
    id: "Uc7/iaCod8",
    description: "Number of translation memory entries in an export",
  },
  pendingCounts: {
    defaultMessage: "Counts will appear when the import finishes.",
    id: "jhLLn9eNRX",
    description: "Message while import counts are unavailable",
  },
  pendingExportCounts: {
    defaultMessage: "The entry count will appear when the export finishes.",
    id: "Ir8kybD8uF",
    description: "Message while export counts are unavailable",
  },
  diagnosticsExpiredTitle: {
    defaultMessage: "Notes about the file are no longer kept",
    id: "bZtKelQR4m",
    description: "Expired import diagnostics title",
  },
  diagnosticsExpiredDescription: {
    defaultMessage: "The counts and the details of the import are still here.",
    id: "pDcGehRDC7",
    description: "Expired import diagnostics explanation",
  },
  diagnosticsTruncatedDescription: {
    defaultMessage: "Only the first ones are shown.",
    id: "rlR4//5uYO",
    description: "Truncated import diagnostics explanation",
  },
  diagnosticUnit: {
    defaultMessage: "Unit {unit, number}",
    id: "Nfp+W4SY/c",
    description: "Import diagnostic unit index",
  },
  details: {
    defaultMessage: "Details",
    id: "b0s2ed8Glp",
    description:
      "Heading of the facts about an import or export: who ran it, when and on which file",
  },
  file: {
    defaultMessage: "File",
    id: "L9C7r6cXAk",
    description: "Label of the type and size of an imported or exported file, such as TMX, 471 KB",
  },
  languages: {
    defaultMessage: "Languages",
    id: "/7/xDW6EGm",
    description: "Label of the languages that an import brought into a translation memory",
  },
  languageFrom: {
    defaultMessage: "from {code}",
    id: "sbINm6m7Ke",
    description:
      "Below the name of a language in the translation memory. Code is what the imported file calls it, such as en",
  },
  languageLeftOut: {
    defaultMessage: "Not imported",
    id: "HlTReJRfPj",
    description: "Below the name of a language in the file that the person chose to leave out",
  },
  existingEntries: {
    defaultMessage: "Existing entries",
    id: "L/sTKI8LHW",
    description: "Label of what an import did with entries that the translation memory already had",
  },
  existingKept: {
    defaultMessage: "Kept",
    id: "ADXpFMZlt4",
    description: "The import kept the entries that the translation memory already had",
  },
  existingReplaced: {
    defaultMessage: "Overwritten",
    id: "M0JWeuR+6K",
    description: "The import replaced the entries that the translation memory already had",
  },
  importFailedTitle: {
    defaultMessage: "Import failed",
    id: "hZHzvLEx8C",
    description: "Title above the reason why an import failed",
  },
  exportFailedTitle: {
    defaultMessage: "Export failed",
    id: "2xve9xGusM",
    description: "Title above the reason why an export failed",
  },
  failedWithoutReason: {
    defaultMessage: "No reason was recorded. Try again.",
    id: "NXnQ/B7LWW",
    description: "Shown when an import or export failed and nothing says why",
  },
  isError: {
    defaultMessage: "Error",
    id: "k0qWfQBBfS",
    description: "A note about an imported file that is an error",
  },
  isWarning: {
    defaultMessage: "Warning",
    id: "tsno11+PYl",
    description: "A note about an imported file that is a warning",
  },
  unitName: {
    defaultMessage: "ID {name}",
    id: "5aglMpEhYv",
    description: "The ID that a TMX file gives to the unit a note is about",
  },
});
