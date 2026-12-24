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

export const tmImportReviewMessages = defineMessages({
  mapTitle: {
    defaultMessage: "Languages in this file",
    id: "/Y+kgYyR2A",
    description: "Heading of the step that maps the languages of a translation memory import",
  },
  mapDescription: {
    defaultMessage: "Choose where each language is saved. Nothing is saved until you confirm.",
    id: "7k8YEbYoFD",
    description: "Explains the language step of a translation memory import",
  },
  stepMap: {
    defaultMessage: "Step 1 of 2",
    id: "Jv902yY9ii",
    description: "Position of the language step in a translation memory import",
  },
  stepReview: {
    defaultMessage: "Step 2 of 2",
    id: "85HJyHZ9JX",
    description: "Position of the review step in a translation memory import",
  },
  fileLocaleColumn: {
    defaultMessage: "In the file",
    id: "sqmpp0erci",
    description: "Column with the languages found in an import file",
  },
  unitsColumn: {
    defaultMessage: "Units",
    id: "MWCZAH6Wap",
    description: "Column with the number of translation units in each language of an import file",
  },
  saveAsColumn: {
    defaultMessage: "Save as",
    id: "q/jUnmwW5Q",
    description: "Column where people choose the locale an import language is saved in",
  },
  sourceLanguage: {
    defaultMessage: "Source",
    id: "ApGv88snQN",
    description: "Marks a language of an import file that its units are translated from",
  },
  saveLocaleAs: {
    defaultMessage: "Save {language} as",
    id: "hlh/jyuzAe",
    description: "Accessible name of the control that maps one language of an import file",
  },
  skipLocale: {
    defaultMessage: "Skip this language",
    id: "m4i3JBk94i",
    description: "Option that leaves one language of an import file out",
  },
  otherLocale: {
    defaultMessage: "Another locale…",
    id: "0ELXxuesuA",
    description: "Option to type a locale that the list does not have",
  },
  otherLocaleLabel: {
    defaultMessage: "Locale code",
    id: "B5c/wGWQ7s",
    description: "Label of the field for typing a locale code such as fr-LU",
  },
  invalidLocale: {
    defaultMessage: "Enter a locale code such as fr-CA.",
    id: "C3TnNr07sK",
    description: "Error when the typed locale code is not valid",
  },
  useLocale: {
    defaultMessage: "Use",
    id: "VrgOpUn6h3",
    description: "Button that applies the typed locale code",
  },
  nothingKept: {
    defaultMessage: "Keep at least one source and one target language.",
    id: "7xYMvvMfdA",
    description: "Why a translation memory import cannot be previewed with every language skipped",
  },
  preview: {
    defaultMessage: "Preview import",
    id: "LmxuYZaTS9",
    description: "Button that checks an import with the chosen languages and options",
  },
  cancel: {
    defaultMessage: "Cancel import",
    id: "gEe2OvqM42",
    description: "Button that ends a translation memory import before anything is saved",
  },
  cancelled: {
    defaultMessage: "Import cancelled. Nothing was saved.",
    id: "RIz16KY1NI",
    description: "Toast after cancelling a translation memory import",
  },
  cancelFailed: {
    defaultMessage: "The import could not be cancelled.",
    id: "/ayESE9c5g",
    description: "Error after trying to cancel a translation memory import",
  },
  previewFailed: {
    defaultMessage: "The preview could not be started.",
    id: "BNApjf1YgK",
    description: "Error after trying to preview a translation memory import",
  },
  reviewTitle: {
    defaultMessage: "What this import changes",
    id: "3W3iwxoH6O",
    description: "Heading of the review step of a translation memory import",
  },
  reviewPending: {
    defaultMessage: "New and updated entries need review. Nothing is saved until you import.",
    id: "lBT3OT6XsJ",
    description: "Tells that imported entries are saved with the needs review status",
  },
  reviewApproved: {
    defaultMessage: "New and updated entries are approved. Nothing is saved until you import.",
    id: "PmgHy/jVem",
    description: "Tells that imported entries are saved with the approved status",
  },
  back: {
    defaultMessage: "Back to languages",
    id: "dXA+MaZK8o",
    description: "Returns from the review of an import to the language step",
  },
  newUnits: {
    defaultMessage: "New",
    id: "SOLKU6Wldf",
    description: "Number of entries an import adds",
  },
  updatedUnits: {
    defaultMessage: "Updated",
    id: "9ZPmgWNmz9",
    description: "Number of entries an import changes",
  },
  unchangedUnits: {
    defaultMessage: "Unchanged",
    id: "RKScrzp9zp",
    description: "Number of units the memory already holds with the same translation",
  },
  skippedUnits: {
    defaultMessage: "Skipped",
    id: "7Vls12mzNG",
    description: "Number of units an import leaves out",
  },
  skippedTitle: {
    defaultMessage: "{count, plural, one {Why # unit is skipped} other {Why # units are skipped}}",
    id: "S1+MgGarFt",
    description: "Heading above the reasons an import leaves units out",
  },
  sampleTitle: {
    defaultMessage: "Sample changes",
    id: "dtz+dp9eUi",
    description: "Heading above a few of the changes an import makes",
  },
  changeColumn: {
    defaultMessage: "Change",
    id: "kTU6VZNPmU",
    description: "Column that says whether a unit is new, updated or skipped",
  },
  sourceColumn: {
    defaultMessage: "Source",
    id: "OBoF7qJO5/",
    description: "Column with the source text of a sample change",
  },
  translationColumn: {
    defaultMessage: "Translation",
    id: "AAos2RKPLA",
    description: "Column with the translation of a sample change",
  },
  localeColumn: {
    defaultMessage: "Locale",
    id: "y478sKdt7i",
    description: "Column with the target locale of a sample change",
  },
  changeNew: {
    defaultMessage: "New",
    id: "d5tZDRbjtZ",
    description: "Badge on a unit that an import adds",
  },
  changeUpdated: {
    defaultMessage: "Updated",
    id: "p67ovrVcU0",
    description: "Badge on a unit that an import changes",
  },
  changeSkipped: {
    defaultMessage: "Skipped",
    id: "RpfCAW5C25",
    description: "Badge on a unit that an import leaves out",
  },
  previousTranslation: {
    defaultMessage: "Before:",
    id: "5enT39qYiG",
    description: "Read before the translation that an import replaces",
  },
  keptTranslation: {
    defaultMessage: "In the memory: {text}",
    id: "Ss9EW6foHF",
    description: "The translation that stays because an import skips a different one",
  },
  downloadReport: {
    defaultMessage: "Download full report",
    id: "Ch6xT8O8bZ",
    description: "Downloads a CSV file with every change an import makes",
  },
  readingFile: {
    defaultMessage: "Reading the file",
    id: "Fdb7LmdhMD",
    description: "Progress label while an import is previewed",
  },
  importing: {
    defaultMessage: "Importing entries",
    id: "f0Y6Y7nyc3",
    description: "Progress label while an import saves its entries",
  },
  slowHint: {
    defaultMessage:
      "Large files take a few minutes. You can leave this page and come back from Import/export history.",
    id: "vUT+S+Ofyg",
    description: "Shown when an import takes longer than ten seconds",
  },
  reasonLocaleSkipped: {
    defaultMessage: "You chose to skip {language}",
    id: "yDCk9PBll7",
    description: "Reason units of an import are left out: their language is skipped",
  },
  reasonSameLocale: {
    defaultMessage: "Source and target are saved as the same locale",
    id: "nkiw8c7JAA",
    description: "Reason units of an import are left out",
  },
  reasonSourceExists: {
    defaultMessage: "The memory already has a different translation",
    id: "Q/xWGGO+O7",
    description: "Reason units of an import are left out: existing entries are kept",
  },
  reasonRepeated: {
    defaultMessage: "Repeated in the file",
    id: "ExCs0nJ4Ve",
    description: "Reason units of an import are left out: an earlier unit has the same source",
  },
  reasonKeyConflict: {
    defaultMessage: "The key and the source belong to two different entries",
    id: "wySMJxHuPT",
    description: "Reason units of an import are left out",
  },
  reasonMissingText: {
    defaultMessage: "No source text or no translation",
    id: "TDFBNuGGXY",
    description: "Reason units of an import are left out",
  },
  reasonInvalidLocale: {
    defaultMessage: "The language code is not valid",
    id: "rCwGqgikp8",
    description: "Reason units of an import are left out",
  },
  reasonInvalidUnit: {
    defaultMessage: "The unit has only one language",
    id: "rdfpAWNtSn",
    description: "Reason units of a TMX import are left out",
  },
  reasonOverLimit: {
    defaultMessage: "The file has more units than one import reads",
    id: "uQKSD6RMIZ",
    description: "Reason units of an import are left out",
  },
  reasonChangedMeanwhile: {
    defaultMessage: "Changed by someone else during the import",
    id: "0yJMt6M/a+",
    description: "Reason units of an import are left out",
  },
  reasonOther: {
    defaultMessage: "Another problem",
    id: "4VIqOvMWW8",
    description: "Reason units of an import are left out, when the app does not know the reason",
  },
});
