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

export const dictionaryWordsPanelMessages = defineMessages({
  loadFailed: {
    defaultMessage: "Couldn't load words for {locale}.",
    id: "97jHIbn5LH",
    description: "Shown instead of a dictionary's words when they failed to load",
  },
  loadMoreFailed: {
    defaultMessage: "Couldn't load more words for {locale}.",
    id: "FgTlkeqxec",
    description: "Shown under the loaded words when the next page of words failed to load",
  },
  search: {
    defaultMessage: "Search {count, plural, one {# word} other {# words}}",
    id: "lZgRwap7W4",
    description: "Placeholder of the search field above a dictionary's word table",
  },
  searchLabel: {
    defaultMessage: "Search words",
    id: "uOAnHJowHI",
    description: "Accessible label of the dictionary word search field",
  },
  sortLabel: {
    defaultMessage: "Sort",
    id: "fdlqyBB73q",
    description: "Label in front of the dictionary word sort menu",
  },
  sortNewest: {
    defaultMessage: "Newest",
    id: "JaJ8GbX/MW",
    description: "Sort dictionary words with the most recently added first",
  },
  sortOldest: {
    defaultMessage: "Oldest",
    id: "rfuLMOUjXp",
    description: "Sort dictionary words with the earliest added first",
  },
  sortAz: {
    defaultMessage: "A–Z",
    id: "akobOg3DjU",
    description: "Sort dictionary words alphabetically",
  },
  sortZa: {
    defaultMessage: "Z–A",
    id: "bysWPKhKOp",
    description: "Sort dictionary words in reverse alphabetical order",
  },
  localeWordCount: {
    defaultMessage: "{count, plural, one {# word} other {# words}} in {locale}",
    id: "cGChnEgjlE",
    description: "How many words the selected locale has",
  },
  matchCount: {
    defaultMessage: "{count, plural, =0 {No matches} one {# match} other {# matches}}",
    id: "znXnyTAI7/",
    description: "How many words match the search",
  },
  selectedCount: {
    defaultMessage: "{count} selected",
    id: "55tC2cTz5j",
    description: "How many words are selected in the word table",
  },
  selectAll: {
    defaultMessage: "Select all shown words",
    id: "BR0D4YEZJA",
    description: "Accessible label of the checkbox that selects every word shown",
  },
  selectWord: {
    defaultMessage: "Select {word}",
    id: "pzRPcUyijF",
    description: "Accessible label of the checkbox that selects one word",
  },
  deletingWords: {
    defaultMessage: "{count, plural, one {Deleting # word} other {Deleting # words}}",
    id: "eKpY8tHyNt",
    description: "Label shown while the selected words are removed",
  },
  movingWords: {
    defaultMessage: "{count, plural, one {Moving # word} other {Moving # words}}",
    id: "FVgAARua4J",
    description: "Label shown while the selected words move to another locale",
  },
  moveToLocale: {
    defaultMessage: "Move to locale",
    id: "r/fxQnQNH3",
    description: "Bulk action that moves the selected words to another locale",
  },
  delete: {
    defaultMessage: "Delete",
    id: "t4/WQdT9XO",
    description: "Bulk action that removes the selected words",
  },
  clear: {
    defaultMessage: "Clear",
    id: "11ww7t3W9I",
    description: "Clears the word selection",
  },
  wordColumn: {
    defaultMessage: "Word",
    id: "YMoFosFdUp",
    description: "Word table column: the accepted word",
  },
  actionsColumn: {
    defaultMessage: "Actions",
    id: "C8oyeP4klm",
    description: "Hidden heading of the dictionary table column that holds the row actions",
  },
  phrase: {
    defaultMessage: "phrase",
    id: "e6/i+KrGBf",
    description:
      "Label after a dictionary entry of several words, such as “Hyper Localise · phrase”",
  },
  addedByColumn: {
    defaultMessage: "Added by",
    id: "/TYnivl5m2",
    description: "Word table column: who added the word",
  },
  addedColumn: {
    defaultMessage: "Added",
    id: "j3LIiWMlDv",
    description: "Word table column: when the word was added",
  },
  importedFile: {
    defaultMessage: "Imported file",
    id: "WwiT/QN8f/",
    description: "Shown as who added a word that came from an imported file",
  },
  unknownMember: {
    defaultMessage: "Former member",
    id: "JGECup6aeB",
    description: "Shown as who added a word when that person is no longer known",
  },
  yesterday: {
    defaultMessage: "Yesterday",
    id: "6GzJOLqeR4",
    description: "When a word was added: yesterday",
  },
  removeWord: {
    defaultMessage: "Remove {word}",
    id: "GAjh/TLN/2",
    description: "Accessible label of the button that removes a word",
  },
  showMore: {
    defaultMessage: "Show {count} more",
    id: "rqkBKWFuOF",
    description: "Loads more words into the word table",
  },
  showing: {
    defaultMessage: "Showing {shown} of {total}",
    id: "N4ndWdBzws",
    description: "How many of the words are shown",
  },
  emptyWords: {
    defaultMessage: "No words in {locale} yet",
    id: "m56THPGs0v",
    description: "Empty state when the selected locale has no words",
  },
  emptyWordsHelp: {
    defaultMessage: "Add one above, paste a list with Add many, or import a file.",
    id: "Q3yJlRyme1",
    description: "Help under the empty word list for people who can edit",
  },
  noMatches: {
    defaultMessage: "No words match “{query}”.",
    id: "5Q0XZRYcor",
    description: "Empty state when the word search finds nothing",
  },
});
