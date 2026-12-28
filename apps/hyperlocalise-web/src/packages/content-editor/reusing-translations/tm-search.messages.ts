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

export const contentEditorTmSearchMessages = defineMessages({
  title: {
    defaultMessage: "Search translations",
    id: "hUA14B7xUp",
    description:
      "Title of the details panel section where translators search the translation memory",
  },
  inputLabel: {
    defaultMessage: "Word or phrase",
    id: "Q7znkuG/6p",
    description: "Accessible label of the translation memory search box",
  },
  inputPlaceholder: {
    defaultMessage: "Search context, TM and glossary ({shortcut})",
    id: "CcbLG2x8rL",
    description:
      "Placeholder of the one search box at the top of the Content Editor Details tab; {shortcut} is the keyboard shortcut that opens it with the selected words, such as ⌘K",
  },
  search: {
    defaultMessage: "Search",
    id: "cqZUCcJ1t4",
    description: "Button that runs the translation memory search",
  },
  scopeLabel: {
    defaultMessage: "Show results from",
    id: "nw6mhQ1yh2",
    description:
      "Accessible label of the choice of which results the Details search box shows: all, context, translation memory or glossary",
  },
  tmInputPlaceholder: {
    defaultMessage: "Search translation memory ({shortcut})",
    id: "rHZALsVH1T",
    description:
      "Placeholder of the search box in the CAT editor's TM panel, which searches translation memory and strings already translated in the project; {shortcut} is the keyboard shortcut, such as ⌘K",
  },
  glossaryInputPlaceholder: {
    defaultMessage: "Search glossary",
    id: "ko4vQ1mNsT",
    description: "Placeholder of the search box in the CAT editor's Glossary panel",
  },
  filterAll: {
    defaultMessage: "All",
    id: "g6kQdZaVQn",
    description: "Details search filter option: show every kind of result",
  },
  filterContext: {
    defaultMessage: "This project",
    id: "xQ0X5ah/H2",
    description:
      "Details search filter option: show other strings in the project that use the words",
  },
  filterTm: {
    defaultMessage: "TM",
    id: "kJRpUXZvsk",
    description: "Details search filter option: show translation memory entries only",
  },
  filterGlossary: {
    defaultMessage: "Glossary",
    id: "eD3AAReX3i",
    description: "Details search filter option: show glossary terms only",
  },
  searching: {
    defaultMessage: "Searching…",
    id: "dMM0KUAI+r",
    description: "Shown while the translation memory search runs",
  },
  searchedAll: {
    defaultMessage: "Searched the translation memory, glossaries and this project’s translations.",
    id: "MYsqHQFitY",
    description: "Under a search in the editor that found nothing, says where it looked",
  },
  searchedContext: {
    defaultMessage: "Searched this project’s translations.",
    id: "o2ZIMfcZnh",
    description: "Under a search in the editor that found nothing, says where it looked",
  },
  searchedTm: {
    defaultMessage: "Searched the translation memory.",
    id: "LNMdx7IuF8",
    description: "Under a search in the editor that found nothing, says where it looked",
  },
  searchedTmAndProject: {
    defaultMessage: "Searched the translation memory and this project’s translations.",
    id: "vLjzDRyOW9",
    description: "Under a search in the editor that found nothing, says where it looked",
  },
  searchedGlossary: {
    defaultMessage: "Searched the glossaries.",
    id: "1YVRNbXKaa",
    description: "Under a search in the editor that found nothing, says where it looked",
  },
  failed: {
    defaultMessage: "Couldn't search the translation memory. Try again.",
    id: "lsH6w7/wiR",
    description: "Shown when the translation memory search request fails",
  },
  resultCount: {
    defaultMessage: "{count, plural, one {# entry} other {# entries}}",
    id: "53iqmMQUvE",
    description: "Badge with the number of translation memory entries the search found",
  },
  changedBy: {
    defaultMessage: "Changed {date} by {name}",
    id: "KYH5vjcBrb",
    description:
      "When and by whom a translation memory entry last changed; {date} is a date such as 3 Dec 2026",
  },
  changed: {
    defaultMessage: "Changed {date}",
    id: "msc5uhyrGn",
    description:
      "When a translation memory entry last changed; {date} is a date such as 3 Dec 2026",
  },
  insert: {
    defaultMessage: "Insert",
    id: "vUGokV28f3",
    description: "Button that adds a translation memory entry's target text to the translation",
  },
  copy: {
    defaultMessage: "Copy",
    id: "4JhdQvKBCi",
    description: "Button that copies a translation memory entry's target text",
  },
  groupTranslationMemory: {
    defaultMessage: "Translation memory",
    id: "aFJaNtJXci",
    description: "Heading of the translation memory results in the translations search",
  },
  groupGlossary: {
    defaultMessage: "Glossary",
    id: "S1LruzyCke",
    description: "Heading of the glossary term results in the translations search",
  },
  groupTranslatedStrings: {
    defaultMessage: "Translated in this project",
    id: "WxHpD4m/Bg",
    description:
      "Heading of the results that are strings already translated in the current project",
  },
  forbiddenTerm: {
    defaultMessage: "Do not use",
    id: "VB3i9mHBa5",
    description: "Badge on a glossary term that is marked forbidden in the target language",
  },
  noTranslation: {
    defaultMessage: "No translation yet",
    id: "wAKG9vNURa",
    description: "Shown in place of a glossary term's translation when it has none",
  },
});
