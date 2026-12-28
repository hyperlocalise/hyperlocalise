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

export const glossaryImportMessages = defineMessages({
  title: {
    defaultMessage: "Import glossary",
    id: "xVjOssa8BJ",
    description: "Heading of the page that imports terms into a glossary",
  },
  backToGlossary: {
    defaultMessage: "Back to glossary",
    id: "GSXQDlRl0/",
    description: "Link from the glossary import page back to the glossary",
  },
  noAccess: {
    defaultMessage: "You can't import into this glossary.",
    id: "+jLjwpZ3yo",
    description:
      "Shown on the glossary import page to people who may not manage the glossary, and for read-only glossaries",
  },
  sourceLegend: {
    defaultMessage: "Import from",
    id: "llb/JSwN10",
    description: "Legend of the choice between a file and a connected TMS as the import source",
  },
  sourceFile: {
    defaultMessage: "A file",
    id: "3OdSlCYcZz",
    description: "Import source choice: a file from this computer",
  },
  sourceFileDescription: {
    defaultMessage: "CSV, TBX or XLSX, up to 25 MB.",
    id: "zqJts5piW/",
    description: "Explains the file import source",
  },
  sourceTms: {
    defaultMessage: "A connected TMS",
    id: "z3ue4b1pDJ",
    description: "Import source choice: a glossary in the connected translation management system",
  },
  sourceTmsDescription: {
    defaultMessage: "Copy a glossary from the TMS this workspace is connected to.",
    id: "n9JkWrIz80",
    description: "Explains the TMS import source",
  },
  preparingPreview: {
    defaultMessage: "Preparing the preview",
    id: "k11zil4QS7",
    description: "Label shown while the preview of a glossary import is started",
  },
  chooseAnotherFile: {
    defaultMessage: "Choose another file",
    id: "OljAyJ9FYE",
    description: "Button that lets the person pick a different glossary file",
  },
  fileTooLarge: {
    defaultMessage: "This file is larger than 25 MB. Split it and import the parts.",
    id: "5ufLKuY9/t",
    description: "Error when the chosen glossary file is over the size limit",
  },
  fileTypeUnsupported: {
    defaultMessage: "Choose a CSV, TBX or XLSX file.",
    id: "HQ9ZUeIjGQ",
    description: "Error when the chosen glossary file has another type",
  },
  uploadFailed: {
    defaultMessage: "Couldn't upload the file. Try again.",
    id: "cxIzVS0m17",
    description: "Error when uploading the glossary file fails",
  },
  fileLanguages: {
    defaultMessage: "Languages in the file: {languages}",
    id: "ZmJJd2DDap",
    description: "Lists the languages found in the chosen glossary file",
  },
  longLayout: {
    defaultMessage:
      "This file has one row per term and names its own columns, so there is nothing to match.",
    id: "3Wi2EBgJdj",
    description: "Shown when the chosen file uses the Hyperlocalise column layout",
  },
  tbxLayout: {
    defaultMessage: "TBX files name their own languages and fields, so there is nothing to match.",
    id: "80EjaADCEh",
    description: "Shown when the chosen file is TBX",
  },
  mappingTitle: {
    defaultMessage: "Match columns",
    id: "W/qE9ipRLc",
    description: "Heading of the table that maps file columns to languages and fields",
  },
  mappingDescription: {
    defaultMessage: "Choose what each column of the file holds.",
    id: "B46lgyV2Ph",
    description: "Text under the column mapping heading",
  },
  columnHeader: {
    defaultMessage: "Column in the file",
    id: "AISmy2z8D8",
    description: "Table header for a column name of the imported file",
  },
  sampleHeader: {
    defaultMessage: "Example",
    id: "Tt0OsCUm3B",
    description: "Table header for example values of a file column",
  },
  targetHeader: {
    defaultMessage: "Holds",
    id: "fCtu+NMFXP",
    description: "Table header for the language or field a file column holds",
  },
  chooseTarget: {
    defaultMessage: "Choose a language",
    id: "PsIzKmKas4",
    description: "Placeholder of the picker for what a file column holds",
  },
  noExactMatch: {
    defaultMessage: "Choose a language · no exact match",
    id: "tHIJTHHyFF",
    description:
      "Highlighted label for a file column that matches no workspace language or concept field",
  },
  targetPickerLabel: {
    defaultMessage: "What the column {column} holds: {target}",
    id: "NC1BS2CabV",
    description: "Accessible name of the picker for what a file column holds",
  },
  targetSearch: {
    defaultMessage: "Search languages and fields",
    id: "aYraa80/ZS",
    description: "Search placeholder in the picker for what a file column holds",
  },
  targetEmpty: {
    defaultMessage: "No matching language or field.",
    id: "GFsk8ejn8r",
    description: "Shown when the search in the column picker finds nothing",
  },
  targetLanguages: {
    defaultMessage: "Languages",
    id: "QP43YMJ6SN",
    description: "Group of languages in the column picker",
  },
  targetFields: {
    defaultMessage: "Concept fields",
    id: "ZhLxTQ67eV",
    description: "Group of concept fields in the column picker",
  },
  targetIgnore: {
    defaultMessage: "Leave out",
    id: "2LdSzZTeM1",
    description: "Choice in the column picker that does not import the column",
  },
  targetAddLocale: {
    defaultMessage: "Use {locale}",
    id: "oK3msJJ7Sn",
    description: "Choice in the column picker for a language code the person typed",
  },
  targetInUse: {
    defaultMessage: "Used by {column}",
    id: "JoEvSG6KnA",
    description: "Marks a language or field another column already holds",
  },
  sourceLanguageMark: {
    defaultMessage: "{language} · source",
    id: "FoVuoSENsh",
    description: "Label of the glossary's source language in the column picker",
  },
  unmatchedColumns: {
    defaultMessage:
      "{count, plural, one {# column has no match and is left out unless you choose what it holds.} other {# columns have no match and are left out unless you choose what they hold.}}",
    id: "raY8N/i3ZG",
    description: "Note under the column mapping about columns without a match",
  },
  missingSourceLanguage: {
    defaultMessage: "Choose the column that holds {language}, the glossary's source language.",
    id: "Gj0oO+a+Cq",
    description: "Error under the column mapping when no column holds the source language",
  },
  fieldConceptId: {
    defaultMessage: "Concept ID",
    id: "2x53blY27/",
    description: "Concept field a file column can hold",
  },
  fieldSubject: {
    defaultMessage: "Subject",
    id: "w0C1FRpMmW",
    description: "Concept field a file column can hold",
  },
  fieldDefinition: {
    defaultMessage: "Definition",
    id: "NJOsCuLZbP",
    description: "Concept field a file column can hold",
  },
  fieldNote: {
    defaultMessage: "Note",
    id: "DEEgO6SjG3",
    description: "Concept or term field in a glossary import",
  },
  fieldUrl: {
    defaultMessage: "URL",
    id: "+5nIpr65aQ",
    description: "Concept or term field in a glossary import",
  },
  fieldFigure: {
    defaultMessage: "Figure",
    id: "W/g5QDyDTC",
    description: "Concept field a file column can hold",
  },
  fieldTranslatable: {
    defaultMessage: "Translatable",
    id: "FZd5Gy9vVO",
    description: "Concept field a file column can hold",
  },
  fieldPartOfSpeech: {
    defaultMessage: "Part of speech",
    id: "jD2s/DF4Ji",
    description: "Term field in a glossary import",
  },
  fieldStatus: {
    defaultMessage: "Status",
    id: "Evlthb2Car",
    description: "Term field in a glossary import",
  },
  fieldPrimaryTerm: {
    defaultMessage: "Primary term",
    id: "jgZ1UEn0Q7",
    description: "Concept field in the preview of a glossary import",
  },
  fieldTerm: {
    defaultMessage: "Term",
    id: "2Qgqs/OqQW",
    description: "Term text in the preview of a glossary import",
  },
  fieldDescription: {
    defaultMessage: "Description",
    id: "Hpaz6ILnwH",
    description: "Term field in the preview of a glossary import",
  },
  fieldGender: {
    defaultMessage: "Gender",
    id: "nvhc3C1hfc",
    description: "Grammatical gender of a term in the preview of a glossary import",
  },
  fieldTermType: {
    defaultMessage: "Term type",
    id: "j0jkkAI/IQ",
    description: "Term field in the preview of a glossary import",
  },
  fieldLemma: {
    defaultMessage: "Lemma",
    id: "A/YWLqAbqt",
    description: "Term field in the preview of a glossary import",
  },
  fieldCaseSensitive: {
    defaultMessage: "Match case",
    id: "l2vGxummmn",
    description: "Term field in the preview of a glossary import",
  },
  fieldForbidden: {
    defaultMessage: "Forbidden",
    id: "VQJvB4w4nB",
    description: "Term field in the preview of a glossary import",
  },
  fieldReviewStatus: {
    defaultMessage: "Review status",
    id: "rYJU1qt/kz",
    description: "Term field in the preview of a glossary import",
  },
  tmsLoading: {
    defaultMessage: "Loading glossaries from the TMS…",
    id: "zzJJsMeOLE",
    description: "Progress while the TMS glossaries load",
  },
  tmsNotConnected: {
    defaultMessage:
      "This workspace has no connected TMS. Connect one in Integrations to copy a glossary from it.",
    id: "EX3fJy8/6D",
    description: "Shown when a TMS is chosen as import source but none is connected",
  },
  tmsEmpty: {
    defaultMessage: "{provider} has no glossaries to copy.",
    id: "qCivcX1SLY",
    description: "Shown when the connected TMS has no glossary",
  },
  tmsLoadFailed: {
    defaultMessage: "Couldn't load the TMS glossaries.",
    id: "jbtSiYCQs8",
    description: "Error when listing the TMS glossaries fails",
  },
  tmsLegend: {
    defaultMessage: "Glossary in {provider}",
    id: "cXXDwyl0TZ",
    description: "Legend of the list of glossaries in the connected TMS",
  },
  tmsTermCount: {
    defaultMessage: "{count, plural, one {# term} other {# terms}}",
    id: "9psJ5jSxJl",
    description: "Number of terms in a TMS glossary",
  },
  previewImport: {
    defaultMessage: "Preview import",
    id: "ZfoxbwcIUE",
    description: "Button that works out what the import would change, without changing anything",
  },
  previewHint: {
    defaultMessage: "Nothing changes until you review the preview and confirm.",
    id: "cPdj6B8u/u",
    description: "Note next to the Preview import button",
  },
  previewFailed: {
    defaultMessage: "Couldn't start the preview. Try again.",
    id: "81vE09hFsc",
    description: "Error when starting the import preview fails",
  },
  reviewTitle: {
    defaultMessage: "Review import",
    id: "sBYH/X/Eig",
    description: "Heading of the page that shows what a glossary import would change",
  },
  reviewPreparing: {
    defaultMessage: "Working out what would change…",
    id: "PNysvN3nqe",
    description: "Progress while the import preview is prepared",
  },
  reviewPreparingSlow: {
    defaultMessage:
      "Still comparing. A large glossary can take a few minutes. Nothing changes until you confirm.",
    id: "GaP1SWFTQ1",
    description:
      "Second line under the import preview progress when it takes more than ten seconds",
  },
  reviewFailedTitle: {
    defaultMessage: "This file can't be imported",
    id: "q01/RydOnn",
    description: "Heading of the error when the import preview failed",
  },
  reviewFailedFallback: {
    defaultMessage: "Couldn't read the file. Check it and try again.",
    id: "5XtD+2sY1v",
    description: "Error when the import preview failed without a reason",
  },
  countNew: {
    defaultMessage: "New",
    id: "PbXYQeSu1h",
    description: "Label of the number of concepts an import adds",
  },
  countUpdated: {
    defaultMessage: "Updated",
    id: "3YQReGXVwd",
    description: "Label of the number of concepts an import changes",
  },
  countUnchanged: {
    defaultMessage: "Unchanged",
    id: "NfLuAmWaPu",
    description: "Label of the number of concepts an import leaves as they are",
  },
  countSkipped: {
    defaultMessage: "Skipped",
    id: "7GsKXJXRfc",
    description: "Label of the number of file rows an import leaves out",
  },
  countRemoved: {
    defaultMessage: "Removed",
    id: "pC/UQOI0ZW",
    description: "Label of the number of concepts a replace import deletes",
  },
  changesTitle: {
    defaultMessage: "Changes",
    id: "ouqLvM1Qfo",
    description: "Heading of the table of concepts an import changes",
  },
  changesEmpty: {
    defaultMessage: "This import changes nothing in the glossary.",
    id: "cE89VN7Wgc",
    description: "Shown when an import preview has no changes",
  },
  conceptHeader: {
    defaultMessage: "Concept",
    id: "HOzJtUmzLB",
    description: "Table header for the concept an import changes",
  },
  changeHeader: {
    defaultMessage: "Change",
    id: "VI9iCnT4I0",
    description: "Table header for the kind of change to a concept",
  },
  detailsHeader: {
    defaultMessage: "Details",
    id: "XWMRCHK+jD",
    description: "Table header for the changed fields of a concept",
  },
  kindNew: {
    defaultMessage: "New",
    id: "71arhSXP8F",
    description: "Badge on a concept the import adds",
  },
  kindUpdated: {
    defaultMessage: "Updated",
    id: "3X99PcxGtu",
    description: "Badge on a concept the import changes",
  },
  kindRemoved: {
    defaultMessage: "Removed",
    id: "13uYvvRX+q",
    description: "Badge on a concept the import deletes",
  },
  moreChanges: {
    defaultMessage: "{count, plural, one {# more change} other {# more changes}}",
    id: "7XC59D9pNN",
    description: "Shown under a concept's changes when only the first are listed",
  },
  skippedTitle: {
    defaultMessage: "Skipped rows",
    id: "SRbPmA4Tsk",
    description: "Heading of the table of file rows an import leaves out",
  },
  rowHeader: {
    defaultMessage: "Row",
    id: "DO2GLM6GCg",
    description: "Table header for the row number in the imported file",
  },
  termHeader: {
    defaultMessage: "Term",
    id: "FyM0VYW2vb",
    description: "Table header for the term of a skipped file row",
  },
  reasonHeader: {
    defaultMessage: "Reason",
    id: "ua276MDdHD",
    description: "Table header for why a file row is skipped",
  },
  truncated: {
    defaultMessage: "Only the first rows are listed. The counts cover the whole file.",
    id: "1w5akDUMdw",
    description: "Note when an import preview has more rows than are listed",
  },
  skipConceptExists: {
    defaultMessage: "The glossary already has this concept, and Add new only leaves it as it is.",
    id: "SN9h8ddD2X",
    description: "Reason a row is skipped by an import that only adds concepts",
  },
  skipConceptNotFound: {
    defaultMessage: "The glossary does not have this concept, and Update existing adds none.",
    id: "Zl3pVsIq2l",
    description: "Reason a row is skipped by an import that only updates concepts",
  },
  skipNoTerms: {
    defaultMessage: "The row has no term in any matched language.",
    id: "9KrJApTV1S",
    description: "Reason a file row is skipped",
  },
  skipNoSourceTerm: {
    defaultMessage: "The concept has no term in the glossary's source language.",
    id: "hBFCneKjWx",
    description: "Reason a file row is skipped",
  },
  skipInvalidLocale: {
    defaultMessage: "The language is not one this glossary can use.",
    id: "7Xj4+4dFC1",
    description: "Reason a file row is skipped",
  },
  picturesTitle: {
    defaultMessage: "Pictures left out",
    id: "0nc6osCsmC",
    description: "Heading of the table of term pictures an import leaves out of a glossary",
  },
  pictureMissing: {
    defaultMessage: "The picture isn't in the file. The term is imported without it.",
    id: "oZpectmBUr",
    description: "Reason a term's picture is left out of a glossary import",
  },
  pictureTooLarge: {
    defaultMessage: "The picture is empty or larger than 5 MB. The term is imported without it.",
    id: "CsbBoQRMlT",
    description: "Reason a term's picture is left out of a glossary import",
  },
  pictureUnsupported: {
    defaultMessage: "The picture isn't a PNG, JPEG or WebP image. The term is imported without it.",
    id: "gGIp+0VByP",
    description: "Reason a term's picture is left out of a glossary import",
  },
  beforeTitle: {
    defaultMessage: "Before you import",
    id: "JKGv7h6UZm",
    description: "Heading of the note above the import button on the review page",
  },
  beforeNothingChanged: {
    defaultMessage:
      "Nothing in the glossary has changed yet. Importing applies the changes to every project that uses it.",
    id: "EmSbF3Oo3c",
    description: "Note on the review page before importing",
  },
  beforeSkipped: {
    defaultMessage:
      "Skipped rows are not imported. To include them, correct the file and choose it again.",
    id: "yZLHsTtYLf",
    description: "Note on the review page when rows are skipped",
  },
  beforeReplace: {
    defaultMessage:
      "Replace all deletes every concept in the glossary first. You can download a backup from the import report.",
    id: "oWTmf20Iae",
    description: "Note on the review page before a replace import",
  },
  beforeStale: {
    defaultMessage:
      "If someone edits the glossary before you import, the result can differ from this preview.",
    id: "LeYpE89Dor",
    description: "Note on the review page before importing",
  },
  replaceBlocked: {
    defaultMessage:
      "Replace all needs a file without errors. Correct the skipped rows, then choose the file again.",
    id: "QxX/f0ReJ4",
    description: "Error on the review page when a replace import has rows with errors",
  },
  importConcepts: {
    defaultMessage: "{count, plural, one {Import # concept} other {Import # concepts}}",
    id: "NGs2q6IkOb",
    description: "Button that applies the previewed glossary import",
  },
  commitFailed: {
    defaultMessage: "Couldn't start the import. Try again.",
    id: "dqQxSUOFWf",
    description: "Error when applying the previewed glossary import fails",
  },
  alreadyImported: {
    defaultMessage: "This preview has been imported.",
    id: "NepagDoNBr",
    description: "Shown on a preview that was already applied",
  },
  viewImport: {
    defaultMessage: "View import",
    id: "0GAlqdFPoE",
    description: "Link from an applied preview to its import report",
  },
  importDeduplicate: {
    defaultMessage: "Merge entries that are already in the glossary",
    id: "Tnu8zR3u89",
    description:
      "Glossary import option: merge imported entries into existing ones with the same source term",
  },
  importDeduplicateDescription: {
    defaultMessage:
      "An entry whose source term matches an existing one, ignoring case, is added to it instead of being imported again.",
    id: "UK53vyc7Hy",
    description:
      "Explains the glossary import option that merges entries with matching source terms",
  },
  importFormats: {
    defaultMessage: "Choose a TBX, XLSX, or CSV file",
    id: "tOAFgS8YTm",
    description: "Accepted glossary import file formats",
  },
  importModeLabel: {
    defaultMessage: "Import mode",
    id: "anXAoJqaIO",
    description: "Legend of the glossary import mode choices",
  },
  importModeCreate: {
    defaultMessage: "Add new only",
    id: "8EM/sx3cCh",
    description: "Glossary import mode that only adds concepts the glossary does not have",
  },
  importModeCreateDescription: {
    defaultMessage: "Skip concepts that already exist. Nothing is changed.",
    id: "rlIYMvEopJ",
    description: "Explains the add-new-only glossary import mode",
  },
  importModeUpdate: {
    defaultMessage: "Update existing",
    id: "8Rx0UNPd3K",
    description: "Glossary import mode that only changes concepts the glossary already has",
  },
  importModeUpdateDescription: {
    defaultMessage: "Overwrite matching concepts with the file. Don't add new ones.",
    id: "gTPKRwAtaV",
    description: "Explains the update-existing glossary import mode",
  },
  importModeMerge: {
    defaultMessage: "Merge",
    id: "sZX0P4Wyer",
    description: "Glossary import mode that adds new concepts and missing terms",
  },
  importModeRecommended: {
    defaultMessage: "Recommended",
    id: "UY6E9fZosc",
    description: "Marks the recommended glossary import mode",
  },
  importModeMergeDescription: {
    defaultMessage: "Add new concepts and add missing terms to existing ones. Keeps your edits.",
    id: "jWRnDE9sMi",
    description: "Explains the merge glossary import mode",
  },
  importModeReplace: {
    defaultMessage: "Replace all",
    id: "dgDyV5XBsq",
    description: "Glossary import mode that deletes every concept before importing",
  },
  importModeReplaceDescription: {
    defaultMessage:
      "{count, plural, one {Deletes the # concept first, then imports the file.} other {Deletes all # concepts first, then imports the file.}} Can't be undone.",
    id: "Lb1ep5DP6N",
    description: "Explains the replace-all glossary import mode",
  },
});
