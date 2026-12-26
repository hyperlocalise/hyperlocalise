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

export const listSizeMessages = defineMessages({
  strings: {
    defaultMessage: "{count, plural, one {# string} other {# strings}}",
    id: "mV5y3xzAdJ",
    description: "Number of strings in the current file, shown next to the file name",
  },
  words: {
    defaultMessage: "{count, plural, one {# word} other {# words}}",
    id: "s0MCVVyK9l",
    description:
      "How many source words the strings have that a search or filter leaves in the content editor's list",
  },
  stringsAndWords: {
    defaultMessage: "{strings} · {words}",
    id: "e2gE6iUGhS",
    description:
      "Size of a filtered list in the content editor. {strings} is such as 12 strings, and {words} such as 148 words.",
  },
});
