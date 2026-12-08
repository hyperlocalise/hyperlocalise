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
    defaultMessage: "Search for a word or phrase",
    id: "yhiM+jTFPC",
    description: "Placeholder of the translation memory search box",
  },
  search: {
    defaultMessage: "Search",
    id: "cqZUCcJ1t4",
    description: "Button that runs the translation memory search",
  },
  scopeLabel: {
    defaultMessage: "Search in",
    id: "BDlcOh7kgi",
    description:
      "Accessible label of the choice between searching source text, target text or both",
  },
  scopeBoth: {
    defaultMessage: "Both",
    id: "t82RlSuYsN",
    description: "Translation memory search option: match the source or the target text",
  },
  scopeSource: {
    defaultMessage: "Source",
    id: "M26UuBRBOO",
    description: "Translation memory search option: match the source text only",
  },
  scopeTarget: {
    defaultMessage: "Target",
    id: "gVAP087Tox",
    description: "Translation memory search option: match the target text only",
  },
  hint: {
    defaultMessage: "Select words in the editor and press {shortcut} to search for them.",
    id: "xfw0t8nDEu",
    description:
      "Hint under the translation memory search box; {shortcut} is the keyboard shortcut, such as ⌘⇧F",
  },
  searching: {
    defaultMessage: "Searching…",
    id: "dMM0KUAI+r",
    description: "Shown while the translation memory search runs",
  },
  noResults: {
    defaultMessage:
      "Nothing in the translation memory, glossaries or translations contains “{query}”.",
    id: "rmASIUIzDU",
    description:
      "Shown when the translation memory search finds nothing; {query} is the search text",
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
  copied: {
    defaultMessage: "Copied",
    id: "YNhey/du/Z",
    description:
      "Shown on the copy button after a translation memory entry's target text is copied",
  },
});
