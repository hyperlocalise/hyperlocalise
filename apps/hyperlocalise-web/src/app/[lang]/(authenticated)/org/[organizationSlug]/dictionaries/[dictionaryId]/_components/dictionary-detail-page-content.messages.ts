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
  wordCount: {
    defaultMessage: "{count, plural, one {# word} other {# words}} in all locales",
    id: "KPr0MyCK2+",
    description: "Badge showing total words across locales",
  },
  localeWordCount: {
    defaultMessage: "{count, plural, one {# word} other {# words}} in {locale}",
    id: "RKHJ/olpXP",
    description: "Count of accepted words for the selected locale",
  },
  wordsTitle: {
    defaultMessage: "Accepted words",
    id: "EWqf+wk5hx",
    description: "Heading for the dictionary word list",
  },
  localeLabel: {
    defaultMessage: "Locale",
    id: "XqqfNoZo8g",
    description: "Label for the dictionary word locale field",
  },
  localePlaceholder: {
    defaultMessage: "en-US",
    id: "Y01+ehgMD/",
    description: "Placeholder for the dictionary word locale field",
  },
  wordLabel: {
    defaultMessage: "Word",
    id: "jCG2fHTnxO",
    description: "Label for the dictionary word field",
  },
  wordPlaceholder: {
    defaultMessage: "Enter a word with no spaces",
    id: "0aFWt2tFbQ",
    description: "Placeholder for the dictionary word field",
  },
  addWord: {
    defaultMessage: "Add word",
    id: "hT8TORYOoH",
    description: "Button to add a word to a dictionary",
  },
  importWords: {
    defaultMessage: "Import .txt",
    id: "4ZxN6a87ES",
    description: "Button to import dictionary words from a text file",
  },
  exportWords: {
    defaultMessage: "Export .txt",
    id: "W4qYapn7Ip",
    description: "Button to export dictionary words for a locale",
  },
  deleteWord: {
    defaultMessage: "Remove {word}",
    id: "Xl8JhoJHYV",
    description: "Accessible label to remove a word from a dictionary",
  },
  emptyWords: {
    defaultMessage: "No words in {locale} yet",
    id: "0B9Kgibbr3",
    description: "Heading when a dictionary locale has no words",
  },
  loadMore: {
    defaultMessage: "Load more",
    id: "aONT/Ovdyv",
    description: "Button to load the next page of dictionary words",
  },
  usedInLabel: {
    defaultMessage: "Used in projects",
    id: "FzLxCVsdMI",
    description: "Heading for projects that use this dictionary",
  },
  assignProject: {
    defaultMessage: "Assign project",
    id: "Ief3/fvC7r",
    description: "Button to assign a dictionary to a project",
  },
  removeProject: {
    defaultMessage: "Remove {name}",
    id: "Y3oa11bv9U",
    description: "Accessible label to remove a project from a dictionary",
  },
  emptyProjects: {
    defaultMessage: "No projects yet",
    id: "NWpOs8l31w",
    description: "Empty state when a dictionary has no attached projects",
  },
  noAssignableProjects: {
    defaultMessage: "No other projects to assign.",
    id: "m4SFetgyeJ",
    description: "Empty assign-project menu when every project is already attached",
  },
  addFailed: {
    defaultMessage: "Could not add that word.",
    id: "yMNDubivS/",
    description: "Error when adding a dictionary word fails",
  },
  importFailed: {
    defaultMessage: "Could not import those words.",
    id: "ssxhSeQ+xO",
    description: "Error when importing dictionary words fails",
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
  wordRequired: {
    defaultMessage: "Enter a single word with no spaces.",
    id: "HnQHQaB8I0",
    description: "Validation error for an empty or invalid dictionary word",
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
  projectsHelp: {
    defaultMessage: "Spellcheck accepts these words in the projects listed here.",
    id: "NLDM9RXDtT",
    description: "Explanation of the projects assigned to this dictionary",
  },
  emptyWordsHelp: {
    defaultMessage: "Add one above or import a .txt file with one word per line.",
    id: "8OoR1ruse6",
    description: "Instructions when an editable dictionary locale has no words",
  },
});
