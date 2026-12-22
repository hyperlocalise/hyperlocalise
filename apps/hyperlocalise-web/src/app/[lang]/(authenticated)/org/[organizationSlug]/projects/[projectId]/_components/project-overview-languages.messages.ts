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

export const projectOverviewLanguagesMessages = defineMessages({
  title: {
    defaultMessage: "Languages",
    id: "rBrldLbF9v",
    description: "Heading for the target language table on the project overview",
  },
  filteredCount: {
    defaultMessage: "{shown, number} of {total, number}",
    id: "iE2OIMCkCN",
    description: "Number of languages shown after filtering, out of all target languages",
  },
  selectedSummary: {
    defaultMessage: "{count, number} selected · {words}",
    id: "hUvaLJImGO",
    description: "Languages picked for bulk translation and the words they still need",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "qnA1CAbLe8",
    description: "Leaves language selection for bulk translation",
  },
  translateSelected: {
    defaultMessage: "Translate selected",
    id: "avEu/cJ1rl",
    description: "Starts agent translation for the selected languages",
  },
  searchPlaceholder: {
    defaultMessage: "Search languages",
    id: "aFnbiGhFOW",
    description: "Placeholder and label for the language search field",
  },
  clearSearch: {
    defaultMessage: "Clear search",
    id: "iKSZBJnB4K",
    description: "Clears the language search",
  },
  filter: {
    defaultMessage: "Filter",
    id: "m1nFWsc8WB",
    description: "Button that opens the language status filter",
  },
  filterHeading: {
    defaultMessage: "Language status",
    id: "ME7gZOd9SN",
    description: "Heading of the language status filter menu",
  },
  filterAll: {
    defaultMessage: "All languages",
    id: "yek5eXJhop",
    description: "Language status filter option that shows every language",
  },
  removeStatusFilter: {
    defaultMessage: "Remove status filter",
    id: "ailY9Jg+lB",
    description: "Clears the language status filter",
  },
  sortAz: {
    defaultMessage: "Sort A–Z",
    id: "MLT8R4HzUv",
    description: "Sorts languages alphabetically",
  },
  sortZa: {
    defaultMessage: "Sort Z–A",
    id: "uXNlRagTEb",
    description: "Sorts languages in reverse alphabetical order",
  },
  sortLeastTranslated: {
    defaultMessage: "Least translated first",
    id: "t+k9yDKxi2",
    description: "Sorts languages by progress, with the most work left first",
  },
  sortMostTranslated: {
    defaultMessage: "Most translated first",
    id: "x/iAhlwRYK",
    description: "Sorts languages by progress, with the least work left first",
  },
  selectAll: {
    defaultMessage: "Select all languages",
    id: "11h1fHIWw0",
    description: "Checkbox that selects every visible language for bulk translation",
  },
  selectLanguage: {
    defaultMessage: "Select {language}",
    id: "VRP8t4x92K",
    description: "Checkbox that selects one language for bulk translation",
  },
  columnLanguage: {
    defaultMessage: "Target language",
    id: "KlBel/0BXa",
    description: "Language table column heading",
  },
  columnProgress: {
    defaultMessage: "Word progress",
    id: "HLW5oxYjLx",
    description: "Language table column heading for the progress bar",
  },
  columnTranslated: {
    defaultMessage: "Translated",
    id: "wrmXeUbScV",
    description: "Language table column heading for the translated percent",
  },
  columnApproved: {
    defaultMessage: "Approved",
    id: "0o9J+lkWVi",
    description: "Language table column heading for the approved percent",
  },
  columnStatus: {
    defaultMessage: "Status",
    id: "ygbe82jsIN",
    description: "Language table column heading for the language status",
  },
  columnAction: {
    defaultMessage: "Action",
    id: "g6wwLtiNG1",
    description: "Hidden language table column heading for the row action",
  },
  progressLabel: {
    defaultMessage: "{language} word progress",
    id: "DCvIybpluG",
    description: "Accessible label for one language's progress bar",
  },
  percent: {
    defaultMessage: "{percent}%",
    id: "fbQYU5ujRq",
    description: "A translated or approved percent in the language table",
  },
  mobileProgress: {
    defaultMessage: "{translated}% translated · {approved}% approved",
    id: "7Va5M7LnyN",
    description: "Language progress summary on narrow screens",
  },
  statusFailed: {
    defaultMessage: "Job failed",
    id: "YwcUFCHL1u",
    description: "Language status when its translation job failed",
  },
  statusRetryQueued: {
    defaultMessage: "Retry queued",
    id: "RX+mUobcm1",
    description: "Language status when a failed job was retried and waits to run",
  },
  statusTranslating: {
    defaultMessage: "Translating",
    id: "U+1SnLTlPP",
    description: "Language status while a translation job runs",
  },
  statusNeedsReview: {
    defaultMessage: "Needs review",
    id: "DiLzJyblzO",
    description: "Language status when translations wait for approval",
  },
  statusApproved: {
    defaultMessage: "Approved",
    id: "1XBoVbCeiX",
    description: "Language status when every word is approved",
  },
  statusNotStarted: {
    defaultMessage: "Not started",
    id: "doQ4AY6NtY",
    description: "Language status when nothing is translated yet",
  },
  statusInProgress: {
    defaultMessage: "In progress",
    id: "mqECxKhOYo",
    description: "Language status for a project managed in another TMS",
  },
  statusWordsLeft: {
    defaultMessage: "{count, plural, one {# word left} other {# words left}}",
    id: "2BExRaHcR8",
    description: "Language status with the untranslated word count",
  },
  statusStringsLeft: {
    defaultMessage: "{count, plural, one {# string left} other {# strings left}}",
    id: "3C+dKdmyxq",
    description:
      "Language status with the untranslated string count, when those strings have no countable words",
  },
  inspectJob: {
    defaultMessage: "Inspect job",
    id: "Ig8YdPeZ97",
    description: "Opens the failed job for a language",
  },
  viewJob: {
    defaultMessage: "View job",
    id: "BRHSL1Y3W3",
    description: "Opens a language's job for someone who can only view",
  },
  viewRun: {
    defaultMessage: "View run",
    id: "HGB3b3Iq/X",
    description: "Opens the running translation job for a language",
  },
  review: {
    defaultMessage: "Review",
    id: "zECAFCnsAD",
    description: "Opens translations of a language that wait for review",
  },
  viewStrings: {
    defaultMessage: "View strings",
    id: "Dp+gC39sHG",
    description: "Opens a language's strings read-only",
  },
  openEditor: {
    defaultMessage: "Open editor",
    id: "+GtOMX8pFE",
    description: "Opens a language in the content editor",
  },
  translate: {
    defaultMessage: "Translate",
    id: "Jgsvvhlek/",
    description: "Starts agent translation for one language",
  },
  viewFiles: {
    defaultMessage: "View files",
    id: "5b5O7JGi6H",
    description: "Opens project files for a language managed in another TMS",
  },
  loadErrorTitle: {
    defaultMessage: "Couldn’t load language progress",
    id: "Ye++jGC8St",
    description: "Title when language progress fails to load",
  },
  loadErrorDescription: {
    defaultMessage: "The request didn’t finish. You can still open the editor and work on jobs.",
    id: "d1yo5Lz4i6",
    description: "Description when language progress fails to load",
  },
  retryLoad: {
    defaultMessage: "Retry language progress",
    id: "f/Svgx4qG8",
    description: "Retries loading language progress",
  },
  noLanguages: {
    defaultMessage: "No target languages yet. Add them in project settings.",
    id: "VOqLLYNhrz",
    description: "Shown when a project has no target languages",
  },
  noMatchesInFilter: {
    defaultMessage: "No matches for “{query}” in {filter}",
    id: "isMYF46han",
    description: "Title when the language search and status filter together match nothing",
  },
  noMatches: {
    defaultMessage: "No matches for “{query}”",
    id: "qHVD1hyYzY",
    description: "Title when the language search matches nothing",
  },
  noMatchesFilterOnly: {
    defaultMessage: "No languages in {filter}",
    id: "ImKGvQX9UC",
    description: "Title when the status filter matches nothing",
  },
  noMatchesHint: {
    defaultMessage:
      "Clear the search to see the {count, plural, one {# language} other {# languages}} in {filter}.",
    id: "dCW/ya1ON4",
    description: "Hint when the search hides languages that match the status filter",
  },
  noMatchesGeneric: {
    defaultMessage: "Try another name or language code.",
    id: "xAH5+1In5D",
    description: "Hint when the language search matches nothing",
  },
  pagination: {
    defaultMessage: "Language pages",
    id: "BH1ZQ1Yn3T",
    description: "Accessible label for language table pagination",
  },
  showingRange: {
    defaultMessage: "Showing {first, number}–{last, number} of {total, number} languages",
    id: "1XZIE8J0Vq",
    description: "Which languages the current page shows",
  },
  pageOf: {
    defaultMessage: "Page {page, number} of {count, number}",
    id: "YlJw7576VW",
    description: "Current language table page",
  },
  previousPage: {
    defaultMessage: "Previous page",
    id: "wN+BJDu2D/",
    description: "Shows the previous page of languages",
  },
  nextPage: {
    defaultMessage: "Next page",
    id: "jjUqisNQHp",
    description: "Shows the next page of languages",
  },
  wordsCount: {
    defaultMessage: "{count, plural, one {# word} other {# words}}",
    id: "tm8c+wYCsf",
    description: "Project overview languages: word count in the selection summary",
  },
});
