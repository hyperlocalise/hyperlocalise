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

export const dictionaryLocalePickerMessages = defineMessages({
  triggerWords: {
    defaultMessage: "{count, plural, one {# word} other {# words}}",
    id: "bMQ4BkXwGl",
    description: "Locale picker button, after the language: how many words it has",
  },
  triggerLabel: {
    defaultMessage: "Language: {locale}. Change language",
    id: "mvY7dDTE/l",
    description: "Accessible label of the dictionary locale picker button",
  },
  search: {
    defaultMessage: "Search languages",
    id: "w4fLk7EUKP",
    description: "Placeholder of the search field in the dictionary locale picker",
  },
  inDictionary: {
    defaultMessage: "In this dictionary",
    id: "JKE/sROEys",
    description: "Locale picker group: locales that already have words",
  },
  inProjects: {
    defaultMessage: "Other languages in assigned projects",
    id: "fBE80j552M",
    description: "Locale picker group: locales of assigned projects that have no words yet",
  },
  addLocale: {
    defaultMessage: "Add language",
    id: "IVnwGG7nm4",
    description: "Locale picker action that starts a locale the list doesn't have",
  },
  addLocaleHint: {
    defaultMessage: "Any language code, like pt-BR",
    id: "LO+4QTsJdt",
    description: "Hint next to Add locale when nothing is typed yet",
  },
  addTypedLocale: {
    defaultMessage: "Add {locale}",
    id: "YwhvYOaUOe",
    description: "Locale picker action that starts the locale code typed in the search",
  },
  noMatch: {
    defaultMessage: "No language matches. Type a language code, like pt-BR.",
    id: "QKiknG2c56",
    description: "Locale picker empty state",
  },
  selected: {
    defaultMessage: "Selected",
    id: "jfKIxxZ135",
    description: "Accessible label of the check mark on the selected locale",
  },
});
