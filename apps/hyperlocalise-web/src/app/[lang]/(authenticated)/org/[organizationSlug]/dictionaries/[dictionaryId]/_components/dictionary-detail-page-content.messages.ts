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

export const dictionaryDetailMessages = defineMessages({
  loadFailed: {
    defaultMessage: "Failed to load this dictionary.",
    id: "uKarjEkmmM",
    description: "Error when a dictionary detail page cannot load",
  },
  backToDictionaries: {
    defaultMessage: "Dictionaries",
    id: "BfRP/nBJGO",
    description: "Back link from dictionary detail to the list page",
  },
  descriptionFallback: {
    defaultMessage:
      "Words listed here are skipped by spellcheck in the projects that use this dictionary.",
    id: "vQbuGXT3Ma",
    description: "Fallback description when a dictionary has no description",
  },
  wordsTitle: {
    defaultMessage: "Accepted words",
    id: "EWqf+wk5hx",
    description: "Heading for the dictionary word list",
  },
  wordLabel: {
    defaultMessage: "Word or phrase",
    id: "wWKN3a1R6q",
    description: "Label for the dictionary word field",
  },
  wordPlaceholder: {
    defaultMessage: "Add a word or phrase, like Node.js or AT&T",
    id: "ybKLC/M4Qc",
    description: "Placeholder for the dictionary word field",
  },
  addWord: {
    defaultMessage: "Add word",
    id: "hT8TORYOoH",
    description: "Button to add a word to a dictionary",
  },
  importWords: {
    defaultMessage: "Import",
    id: "pHj5D5hJU+",
    description: "Button to import dictionary words from a text file",
  },
  exportWords: {
    defaultMessage: "Export .txt",
    id: "W4qYapn7Ip",
    description: "Button to export dictionary words for a locale",
  },
  addFailed: {
    defaultMessage: "Could not add that word.",
    id: "yMNDubivS/",
    description: "Error when adding a dictionary word fails",
  },
  exportFailed: {
    defaultMessage: "Could not export words for this locale.",
    id: "V21lzZzbHn",
    description: "Error when exporting dictionary words fails",
  },
  attachFailed: {
    defaultMessage: "Could not attach that project.",
    id: "uFYNRK7fNC",
    description: "Error when attaching a dictionary to a project fails",
  },
  moreActions: {
    defaultMessage: "More actions",
    id: "RhmlCVOrxz",
    description: "Accessible label for the dictionary detail overflow menu",
  },
  deleteDictionary: {
    defaultMessage: "Delete dictionary",
    id: "iDirbS65Em",
    description: "Button to delete the current dictionary",
  },
  confirmDeleteDictionaryTitle: {
    defaultMessage: "Delete this dictionary?",
    id: "GutPXDHoRd",
    description: "Title of the dictionary deletion confirmation dialog",
  },
  confirmDeleteDictionaryDescription: {
    defaultMessage:
      "This permanently deletes {dictionaryName} and all of its accepted words. This action cannot be undone.",
    id: "keB6ISfBZ6",
    description: "Description of the dictionary deletion confirmation dialog",
  },
  deleteDictionaryFailed: {
    defaultMessage: "Unable to delete dictionary",
    id: "46YLTYWLk2",
    description: "Fallback error when deleting a dictionary fails",
  },
  dictionaryDeleted: {
    defaultMessage: "Dictionary deleted",
    id: "Nfgyq1HnJz",
    description: "Toast after a dictionary is deleted successfully",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "bAcsTcwDMg",
    description: "Button to dismiss the dictionary deletion confirmation dialog",
  },
  localeHelp: {
    defaultMessage: "Choose the locale to view or manage its words.",
    id: "dqVmSI7Y+k",
    description: "Help text for the locale input when the user can edit dictionary words",
  },
  readOnlyLocaleHelp: {
    defaultMessage: "Choose the locale to view or export its words.",
    id: "qPbHzaZVPS",
    description: "Help text for the locale input on a read-only dictionary",
  },
  headerWordCount: {
    defaultMessage: "{count, plural, one {# word} other {# words}}",
    id: "Ovc+wyCNou",
    description: "Total words in a dictionary, under its name",
  },
  headerLocaleCount: {
    defaultMessage: "{count, plural, one {# locale} other {# locales}}",
    id: "kJWLcuYqX6",
    description: "Number of locales with words, under the dictionary name",
  },
  moreLocales: {
    defaultMessage: "+{count} more",
    id: "ezDOv6N55F",
    description: "Chip for locales not shown in the dictionary header",
  },
  addMany: {
    defaultMessage: "Add many",
    id: "3Yet9b+/H5",
    description: "Opens the dialog for pasting many words",
  },
  editDetails: {
    defaultMessage: "Rename and edit description",
    id: "EfbRxA6A+J",
    description: "More menu: edit the dictionary name and description",
  },
  duplicate: {
    defaultMessage: "Duplicate",
    id: "BxkrpO2PDA",
    description: "More menu: copy the dictionary with its words",
  },
  exportAll: {
    defaultMessage: "Export all locales (.csv)",
    id: "MC94D5YsJr",
    description: "More menu: download every locale's words",
  },
  activity: {
    defaultMessage: "Activity",
    id: "JA4aHy/SWy",
    description: "More menu: open the dictionary's activity",
  },
  archive: {
    defaultMessage: "Archive",
    id: "8Ozc4bYhlg",
    description: "More menu: archive the dictionary",
  },
  restore: {
    defaultMessage: "Restore",
    id: "5GNP/DDQBq",
    description: "More menu: make an archived dictionary active again",
  },
  updateFailed: {
    defaultMessage: "Could not save the dictionary.",
    id: "VOAaPvNe3G",
    description: "Error when saving dictionary details or status fails",
  },
  matchCaseFailed: {
    defaultMessage: "Could not change Match case for this word.",
    id: "CxtqqEukM+",
    description: "Error when turning Match case on or off for a dictionary word fails",
  },
  statusChanged: {
    defaultMessage: "{name} is now {status}",
    id: "172aVBYV0e",
    description: "Toast after the dictionary status changes",
  },
  duplicated: {
    defaultMessage: "Created {name}",
    id: "1p42nlqC7Y",
    description: "Toast after the dictionary is duplicated",
  },
  duplicateFailed: {
    defaultMessage: "Could not duplicate the dictionary.",
    id: "LXnT632z97",
    description: "Error when duplicating fails",
  },
  copyName: {
    defaultMessage: "{name} (copy)",
    id: "ast1jF9sRP",
    description: "Name of a duplicated dictionary",
  },
  wordTooLong: {
    defaultMessage: "Keep words and phrases to {max} characters or fewer.",
    id: "rIe7953Y6r",
    description: "Error when a typed word or phrase is too long",
  },
  wordInvalidCharacters: {
    defaultMessage: "Use only letters, digits, spaces, apostrophes, hyphens, dots and ampersands.",
    id: "TA5dsqcZL6",
    description: "Error when a typed word has other characters",
  },
  wordLength: {
    defaultMessage: "{length}/{max}",
    id: "c3+cbEFhrt",
    description: "Character counter under the word field",
  },
  wordAdded: {
    defaultMessage: "Added {word} to {locale}",
    id: "QvSm7lpQZy",
    description: "Toast after a word is added",
  },
  wordRemoved: {
    defaultMessage: "Removed {word} from {locale}",
    id: "iIZk8SVSDF",
    description: "Toast after a word is removed",
  },
  wordsRemoved: {
    defaultMessage: "{count, plural, one {Removed # word} other {Removed # words}} from {locale}",
    id: "XSEKvev4aI",
    description: "Toast after several words are removed",
  },
  wordsMoved: {
    defaultMessage:
      "{count, plural, one {Moved # word to {locale}} other {Moved # words to {locale}}}",
    id: "ubYQSgazJS",
    description: "Toast after words move to another locale",
  },
  wordsMovedSkipped: {
    defaultMessage:
      "{count, plural, one {# word was already there and stayed put.} other {# words were already there and stayed put.}}",
    id: "MG/ka6vUKq",
    description: "Detail under the move toast when some words were already in the target locale",
  },
  undo: {
    defaultMessage: "Undo",
    id: "h3AuIfBIvo",
    description: "Toast action that undoes the last change",
  },
  removeFailed: {
    defaultMessage: "Could not remove that word.",
    id: "MIFc3hvFhc",
    description: "Error when removing a word fails",
  },
  bulkFailed: {
    defaultMessage: "Could not change those words.",
    id: "P+bc2T+Hvr",
    description: "Error when a bulk word action fails",
  },
  detachFailed: {
    defaultMessage: "Could not remove that project.",
    id: "DkmpbsdgBe",
    description: "Error when removing the dictionary from a project fails",
  },
  archivedReadOnly: {
    defaultMessage: "Archived dictionaries can't be edited. Restore it to make changes.",
    id: "/aJO77A96v",
    description: "Help shown instead of the add field on an archived dictionary",
  },
});
