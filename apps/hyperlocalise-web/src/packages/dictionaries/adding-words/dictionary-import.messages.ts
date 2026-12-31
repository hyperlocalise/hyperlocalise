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

/** Copy shared by Add many, Import words and the import result. */
export const dictionaryImportMessages = defineMessages({
  addManyTitle: {
    defaultMessage: "Add many words",
    id: "Zlq23aUS6v",
    description: "Title of the dialog for pasting many words at once",
  },
  addManyDescription: {
    defaultMessage: "Paste words into {locale}. Words already in the list are skipped.",
    id: "f37oEKhqlz",
    description: "Help at the top of the Add many words dialog",
  },
  wordsLabel: {
    defaultMessage: "Words",
    id: "D5lf4PPOLm",
    description: "Label of the text area for pasted words",
  },
  addManyHelp: {
    defaultMessage: "One word or phrase per line, or separated by commas. Up to {max} at a time.",
    id: "IyD119vEmw",
    description: "Help under the Add many text area",
  },
  tooManyWords: {
    defaultMessage: "That's more than {max} words. Only the first {max} are checked.",
    id: "4q63uaXk8x",
    description: "Warning when more words are pasted than Add many takes at once",
  },
  newCount: {
    defaultMessage: "{count} new",
    id: "EzuzAg2uYz",
    description: "Add many preview: words that will be added",
  },
  alreadyCount: {
    defaultMessage: "{count} already in list",
    id: "MQKkht2H9i",
    description: "Add many preview: words the locale already has",
  },
  invalidCount: {
    defaultMessage: "{count} invalid",
    id: "MUlblJP6ja",
    description: "Add many preview: words that can't be added",
  },
  checking: {
    defaultMessage: "Checking…",
    id: "F+G0Dp6ptg",
    description: "Add many preview is being checked",
  },
  previewFailed: {
    defaultMessage: "Couldn't check these words.",
    id: "S+UJGzL8AS",
    description: "Add many preview: checking the pasted words failed",
  },
  checkFirst: {
    defaultMessage: "Check the list before adding words.",
    id: "vgDrw2RJEu",
    description: "Footnote in the Add many dialog after checking the pasted words failed",
  },
  lineNumber: {
    defaultMessage: "Line {line}",
    id: "p6Vpv+z3/6",
    description: "Line number of a skipped word",
  },
  invalidSkipped: {
    defaultMessage: "Invalid lines are skipped.",
    id: "1RPYnqaFu4",
    description: "Footnote in the Add many dialog",
  },
  addCount: {
    defaultMessage: "{count, plural, =0 {Add words} one {Add # word} other {Add # words}}",
    id: "hJXisWAYBj",
    description: "Button that adds the pasted words",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "fdt5nPbWoM",
    description: "Closes the Add many or Import dialog",
  },
  reasonAlready: {
    defaultMessage: "Already in {locale}",
    id: "J2Y9AqUQvG",
    description: "Why a word was skipped: the locale already has it",
  },
  reasonDuplicate: {
    defaultMessage: "Listed twice",
    id: "6i2KgHphPg",
    description: "Why a word was skipped: it appears twice in what was pasted or uploaded",
  },
  reasonInvalid: {
    defaultMessage: "Contains a character other than letters, digits, spaces, ', -, . and &",
    id: "5iSVxV+gfV",
    description: "Why a word was skipped: it has characters a dictionary word can't have",
  },
  reasonTooLong: {
    defaultMessage: "Longer than 64 characters",
    id: "ra0gv/PMue",
    description: "Why a word was skipped: it's too long",
  },
  reasonLimit: {
    defaultMessage: "Dictionary is full (20,000 words)",
    id: "0RpQ8/WAy1",
    description: "Why a word was skipped: the dictionary reached its word limit",
  },
  addManyFailed: {
    defaultMessage: "Couldn't add those words.",
    id: "Sd/ZvuaZ/1",
    description: "Error when Add many fails",
  },
  addManyDone: {
    defaultMessage: "{count, plural, one {Added # word} other {Added # words}} to {locale}",
    id: "pjDfwXeNfj",
    description: "Toast after Add many succeeds",
  },
  importTitle: {
    defaultMessage: "Import words",
    id: "yfBUf04TET",
    description: "Title of the Import words dialog",
  },
  importDescription: {
    defaultMessage: "Add words from a file. Words already in the dictionary are skipped.",
    id: "pWRBjXp7t7",
    description: "Help at the top of the Import words dialog",
  },
  fileSummary: {
    defaultMessage: "{count, plural, one {# line} other {# lines}}",
    id: "je1ub52FlM",
    description: "Line count of the chosen import file",
  },
  supportedFiles: {
    defaultMessage:
      // oxlint-disable-next-line hyperlocalise/one-name -- The column in the file is called locale.
      "Supports .txt (one word or phrase per line), .csv (word, or locale and word) and .dic files. Up to 10 MB.",
    id: "SURkGkmArL",
    description: "Which files the Import words dialog reads",
  },
  unsupportedFile: {
    defaultMessage: "Choose a .txt, .csv or .dic file.",
    id: "SFDES6Pfnl",
    description: "Error when the chosen import file has another extension",
  },
  fileTooLarge: {
    defaultMessage: "That file is larger than 10 MB.",
    id: "nF3sUuW2Rg",
    description: "Error when the chosen import file is too large",
  },
  fileUnreadable: {
    defaultMessage: "Couldn't read that file.",
    id: "pk+BCkbA6J",
    description: "Error when the chosen import file can't be read",
  },
  emptyFile: {
    defaultMessage: "That file has no words.",
    id: "e33obAbqDl",
    description: "Error when the chosen import file has no words",
  },
  importInto: {
    defaultMessage: "Import into",
    id: "djA7URgUug",
    description: "Label of the choice between one locale and the file's locales",
  },
  localeOnly: {
    defaultMessage: "{locale} only",
    id: "WyDlWgQaXt",
    description: "Import choice: put every word into the selected locale",
  },
  localeOnlyHelp: {
    // oxlint-disable-next-line hyperlocalise/one-name -- The column in the file is called locale.
    defaultMessage: "Ignore the locale column and add every word to {locale}.",
    id: "QVwsioCy9w",
    description: "Explains the one-locale import choice",
  },
  allLocales: {
    defaultMessage: "All languages in the file",
    id: "f2LP9OcTCA",
    description: "Import choice: put each word into the locale its row names",
  },
  allLocalesHelp: {
    defaultMessage: "Add each word to the language its row names.",
    id: "3vPxMvbrQM",
    description: "Explains the import choice that uses the locale column of the file",
  },
  wordsPerLocale: {
    defaultMessage: "Words per language",
    id: "H7Z/2OjM7r",
    description: "Label of the locales in the import file, each with its number of words",
  },
  newLocale: {
    defaultMessage: "New",
    id: "uu/UWyjmO1",
    description: "Tag beside a locale of the import file that the dictionary has no words in yet",
  },
  importNote: {
    defaultMessage: "Words already in the dictionary are skipped.",
    id: "0kta/h52oF",
    description: "Beside the Import words button",
  },
  importWords: {
    defaultMessage: "Import words",
    id: "zERCC+9nzA",
    description: "Button that imports the chosen file",
  },
  importFailed: {
    defaultMessage: "Couldn't import those words.",
    id: "dUTRDIoSqn",
    description: "Error when an import fails",
  },
  importIncomplete: {
    defaultMessage: "Couldn't import all the words.",
    id: "7cPh0SjwgO",
    description: "Title of the error when an import saved some words and then failed",
  },
  addingWords: {
    defaultMessage: "{count, plural, one {Adding # word} other {Adding # words}}",
    id: "IkRkBYopWC",
    description: "Label while pasted or uploaded words are saved to the dictionary",
  },
  importPartial: {
    defaultMessage:
      "{count, plural, one {# word was added, then some failed.} other {# words were added, then some failed.}} {error} Try again to add the rest. Words already added are skipped.",
    id: "R7w3A8WX7r",
    description:
      "Error in the Add many or Import dialog when only some words were saved. {error} is a sentence with the first failure",
  },
  importStopped: {
    defaultMessage:
      "{count, plural, one {Stopped. # word was added.} other {Stopped. # words were added.}} Try again to add the rest. Words already added are skipped.",
    id: "6y6dLFrZKe",
    description: "Message in the Add many or Import dialog after the person stops it part way",
  },
  resultTitle: {
    defaultMessage: "{count, plural, one {Imported # word} other {Imported # words}}",
    id: "YULOBH3nhS",
    description: "Title of the import result",
  },
  resultSkipped: {
    defaultMessage: "{count, plural, one {# skipped} other {# skipped}}",
    id: "e4b87zCuo0",
    description: "How many lines an import skipped, in the result title",
  },
  resultDescription: {
    defaultMessage: "From {fileName} into {locales}.",
    id: "oPDqKwoEiR",
    description: "Detail of the import result",
  },
  resultDuplicates: {
    defaultMessage: "{count, plural, one {# duplicate} other {# duplicates}}",
    id: "Emr4A3zd/h",
    description: "How many duplicate lines an import skipped",
  },
  resultInvalid: {
    defaultMessage: "{count, plural, one {# invalid} other {# invalid}}",
    id: "X6WjSqTeSK",
    description: "How many invalid lines an import skipped",
  },
  showSkipped: {
    defaultMessage: "Show skipped",
    id: "A6Fk1U1LPF",
    description: "Shows the lines an import skipped",
  },
  hideSkipped: {
    defaultMessage: "Hide skipped",
    id: "pZ15PcsoJr",
    description: "Hides the lines an import skipped",
  },
  downloadSkipped: {
    defaultMessage: "Download skipped (.csv)",
    id: "H2A6B53Ysu",
    description: "Downloads the lines an import skipped",
  },
  moreInDownload: {
    defaultMessage: "And {count} more in the download",
    id: "PmSFuo1LAv",
    description: "How many more skipped lines the download has",
  },
  dismiss: {
    defaultMessage: "Dismiss",
    id: "tRWnrlxxPu",
    description: "Closes the import result",
  },
  skippedCsvHeader: {
    // oxlint-disable-next-line hyperlocalise/one-name -- Column names in the file.
    defaultMessage: "line,locale,word,reason",
    id: "ewSkxyP8eV",
    description: "Header row of the skipped lines CSV. Keep the commas.",
  },
});
