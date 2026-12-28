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

export const localeMenuMessages = defineMessages({
  search: {
    defaultMessage: "Search languages",
    id: "HSxBJ8kcuT",
    description: "Search field above a list of locales to choose one from",
  },
  all: {
    defaultMessage: "{count, plural, one {# language} other {All # languages}}",
    id: "QNeLe8aUQk",
    description:
      "The value of a field that holds locales, when all of a project's locales are chosen",
  },
  searchOrCode: {
    defaultMessage: "Search, or type a code such as sw-KE",
    id: "M+cYgki+SL",
    description:
      "Search field above a list of locales. A locale that is not in the list can be typed as its BCP-47 code, such as sw-KE.",
  },
  useCode: {
    defaultMessage: "Use {locale}",
    id: "QgyuJ9pMlJ",
    description:
      "Row that chooses the locale code that was typed, because the list does not have it. locale is a code such as sw-KE.",
  },
  addCode: {
    defaultMessage: "Add {locale}",
    id: "XR6yI1OOf/",
    description:
      "Row that adds the locale code that was typed to the chosen locales, because the list does not have it. locale is a code such as sw-KE.",
  },
});
