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

export const memoryImportOutcomeMessages = defineMessages({
  nothingTitle: {
    defaultMessage: "Nothing was imported",
    id: "+kTYQjpU3C",
    description: "Heading when an import saved no entries",
  },
  nothingDescription: {
    defaultMessage: "Every unit in the file was skipped. The memory is unchanged.",
    id: "Xawj2gK5L4",
    description: "Explains an import that saved no entries because it skipped every unit",
  },
  cancelledTitle: {
    defaultMessage: "Import cancelled",
    id: "cArGWDwncn",
    description: "Heading of an import that a person cancelled",
  },
  cancelledDescription: {
    defaultMessage: "Nothing was saved.",
    id: "dZ80O2xGTa",
    description: "Explains that a cancelled import saved nothing",
  },
  unchangedTitle: {
    defaultMessage: "Nothing to import",
    id: "QH0d3yNjma",
    description: "Heading when the memory already held every translation of an import file",
  },
  unchangedDescription: {
    defaultMessage: "The memory already has every translation in this file.",
    id: "Wzt5/T0kO6",
    description: "Explains an import that changed nothing",
  },
  partialTitle: {
    defaultMessage: "Partly imported",
    id: "Pl3EwujIWX",
    description: "Heading when an import saved some units and skipped others",
  },
  partialDescription: {
    defaultMessage:
      "{skipped, plural, one {# unit was skipped. The rest of the file is in the memory.} other {# units were skipped. The rest of the file is in the memory.}}",
    id: "f9u2ii1qii",
    description: "Explains an import that saved some units of the file and skipped others",
  },
  completeTitle: {
    defaultMessage: "Import complete",
    id: "Z9eaYxIhJw",
    description: "Heading when an import saved every unit it was asked to",
  },
  completeDescription: {
    defaultMessage: "{saved, plural, one {# entry was saved.} other {# entries were saved.}}",
    id: "Z/YRpRVnj9",
    description: "How many entries a complete import saved",
  },
  reviewState: {
    defaultMessage: "Entries from this file: {states}.",
    id: "ViC7N36Im5",
    description:
      "Review states of the entries an import wrote. States is a list such as '3 need review, 1 approved'",
  },
  statePending: {
    defaultMessage: "{count, plural, one {# needs review} other {# need review}}",
    id: "4hvaJMAvMm",
    description: "Number of imported entries that need review, in a list of review states",
  },
  stateApproved: {
    defaultMessage: "{count, plural, one {# approved} other {# approved}}",
    id: "7pimRjt3Ce",
    description: "Number of imported entries that are approved, in a list of review states",
  },
  stateRejected: {
    defaultMessage: "{count, plural, one {# rejected} other {# rejected}}",
    id: "6E7K+Ziwuv",
    description: "Number of imported entries that are rejected, in a list of review states",
  },
  issuesTitle: {
    defaultMessage: "What to fix",
    id: "Yufc3xUxcH",
    description: "Heading above the problems of an import file, grouped by problem",
  },
  issueColumn: {
    defaultMessage: "Problem",
    id: "bHfIBGOZIp",
    description: "Column with the reason units of a file were not imported",
  },
  rowsColumn: {
    defaultMessage: "Rows",
    id: "c7bjVl9GTH",
    description: "Column with the row numbers of a table file that have a problem",
  },
  unitsColumn: {
    defaultMessage: "Units",
    id: "4i3UdCdFae",
    description: "Column with the unit numbers of a TMX or XLIFF file that have a problem",
  },
  fixColumn: {
    defaultMessage: "What to do",
    id: "brHvyu0U6e",
    description: "Column with the suggested fix for a problem in an import file",
  },
  moreRows: {
    defaultMessage: "{rows} and {count, number} more",
    id: "iOlikwRhjD",
    description: "Row numbers, when there are more than the page lists",
  },
  wholeFile: {
    defaultMessage: "Whole file",
    id: "JIeMaFczdM",
    description: "Shown instead of row numbers when a problem is about the whole import file",
  },
  unknownRows: {
    defaultMessage: "{count, plural, one {# unit} other {# units}}",
    id: "FQFR51crAG",
    description: "Number of units with a problem, when their row numbers are not known",
  },
  importCorrected: {
    defaultMessage: "Import corrected file",
    id: "eaZ/LZXkrK",
    description: "Button that imports a corrected file into the same translation memory",
  },
  downloadSkipped: {
    defaultMessage: "Download skipped rows",
    id: "CRPUyhr5a4",
    description: "Button that downloads a CSV file with the units an import skipped",
  },
  history: {
    defaultMessage: "Import/export history",
    id: "s4r+QyVxKu",
    description: "Link back to the imports and exports of a translation memory",
  },
  unreadable: {
    defaultMessage: "Couldn't read the file",
    id: "e4Cdf5vioL",
    description: "Problem with a whole import file",
  },
  fixUnreadable: {
    defaultMessage: "Export the file again from the tool that made it, then import it again.",
    id: "rCzfuVNu5T",
    description: "Suggested fix for a damaged import file",
  },
  missingColumns: {
    defaultMessage: "Required columns are missing",
    id: "W2S8WXI4OQ",
    description: "Problem with a CSV or XLSX import file",
  },
  fixMissingColumns: {
    defaultMessage:
      "Name the columns source_locale, target_locale, source_text and target_text in the first row.",
    id: "xfzvtHAQg1",
    description: "Suggested fix for a table file without the required columns",
  },
  emptyWorkbook: {
    defaultMessage: "The workbook is empty",
    id: "613C67KUVu",
    description: "Problem with an XLSX import file",
  },
  fixEmptyWorkbook: {
    defaultMessage: "Add the rows to the first sheet.",
    id: "VhyBvDs2Z/",
    description: "Suggested fix for an empty workbook",
  },
  unsupportedVersion: {
    defaultMessage: "This XLIFF version is not supported",
    id: "NJzQZ4/0pe",
    description: "Problem with an XLIFF import file",
  },
  fixUnsupportedVersion: {
    defaultMessage: "Export the file as XLIFF 1.2 or 2.0.",
    id: "Y9TJoBO4H8",
    description: "Suggested fix for an XLIFF file of an unsupported version",
  },
  missingTarget: {
    defaultMessage: "The file has no target language",
    id: "Sn6kOXsVRj",
    description: "Problem with an XLIFF import file",
  },
  fixMissingTarget: {
    defaultMessage: "Set the target language in the file, then import it again.",
    id: "z7NpuMZcdH",
    description: "Suggested fix for an XLIFF file that names no target language",
  },
  fixMissingText: {
    defaultMessage: "Fill in the source text and the translation, or delete the row.",
    id: "HlC/UDbdA+",
    description: "Suggested fix for a row without text",
  },
  fixInvalidLocale: {
    defaultMessage: "Use a language code such as fr-FR.",
    id: "KcUKZQMlNM",
    description: "Suggested fix for a row with an invalid language code",
  },
  fixInvalidUnit: {
    defaultMessage: "Give the unit a source and a target language.",
    id: "0aCrOJR62z",
    description: "Suggested fix for a TMX unit with only one language",
  },
  fixSourceExists: {
    defaultMessage:
      "To replace the translation in the memory, import the file again with Overwrite.",
    id: "A/M3hZ37zh",
    description: "Suggested fix for a unit skipped because the memory has another translation",
  },
  fixRepeated: {
    defaultMessage: "Keep one of the rows, or give each its own context.",
    id: "/p3PRysOIq",
    description: "Suggested fix for a source that an import file repeats",
  },
  fixKeyConflict: {
    defaultMessage: "Correct the key, or remove it.",
    id: "n71bMB2pKW",
    description: "Suggested fix for a unit whose key belongs to another entry",
  },
  fixSameLocale: {
    defaultMessage: "Import the file again and save the two languages as different locales.",
    id: "coL4HNtDg7",
    description: "Suggested fix for units whose source and target were mapped to one locale",
  },
  fixLocaleSkipped: {
    defaultMessage: "To add them, import the file again and choose a locale for this language.",
    id: "Ue1gTih18L",
    description: "Suggested fix for units of a language that the person skipped",
  },
  fixOverLimit: {
    defaultMessage: "Split the file, and import each part.",
    id: "ssrs+/yAzY",
    description: "Suggested fix for a file with too many units",
  },
  fixTryAgain: {
    defaultMessage: "Import the file again.",
    id: "yS0uWgju3l",
    description: "Suggested fix for units that someone else changed during the import",
  },
  fixOther: {
    defaultMessage: "Correct the file, then import it again.",
    id: "1+Z+Nbh1Mz",
    description: "Suggested fix for a problem the app has no advice for",
  },
});
