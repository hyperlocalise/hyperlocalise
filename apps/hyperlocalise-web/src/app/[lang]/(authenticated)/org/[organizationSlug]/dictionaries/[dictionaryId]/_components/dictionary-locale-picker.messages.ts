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
    defaultMessage: "{name} · {count, plural, one {# word} other {# words}}",
    id: "ZMPEhuMzMb",
    description: "Locale picker button: language name and how many words that locale has",
  },
  triggerLabel: {
    defaultMessage: "Locale: {locale}. Change locale",
    id: "O6GJIz1NSl",
    description: "Accessible label of the dictionary locale picker button",
  },
  search: {
    defaultMessage: "Search locales",
    id: "2MiowClvYb",
    description: "Placeholder of the search field in the dictionary locale picker",
  },
  inDictionary: {
    defaultMessage: "In this dictionary",
    id: "JKE/sROEys",
    description: "Locale picker group: locales that already have words",
  },
  inProjects: {
    defaultMessage: "Other locales in assigned projects",
    id: "byAexmT+Vr",
    description: "Locale picker group: locales of assigned projects that have no words yet",
  },
  addLocale: {
    defaultMessage: "Add locale",
    id: "Db+C+EB0G7",
    description: "Locale picker action that starts a locale the list doesn't have",
  },
  addLocaleHint: {
    defaultMessage: "Any locale code, like pt-BR",
    id: "fPLc9/1KDv",
    description: "Hint next to Add locale when nothing is typed yet",
  },
  addTypedLocale: {
    defaultMessage: "Add {locale}",
    id: "YwhvYOaUOe",
    description: "Locale picker action that starts the locale code typed in the search",
  },
  noMatch: {
    defaultMessage: "No locale matches. Type a locale code, like pt-BR.",
    id: "/Y2pAG5P1P",
    description: "Locale picker empty state",
  },
  selected: {
    defaultMessage: "Selected",
    id: "jfKIxxZ135",
    description: "Accessible label of the check mark on the selected locale",
  },
});
