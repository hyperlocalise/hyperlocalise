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

export const nearbyStringsMessages = defineMessages({
  before: {
    defaultMessage: "Strings before {key}",
    id: "W/Fctjxewf",
    description:
      "Read by screen readers in the filtered string list: the group of strings that come just before a string in its file. key is the string's key",
  },
  after: {
    defaultMessage: "Strings after {key}",
    id: "KqdJFbq9cb",
    description:
      "Read by screen readers in the filtered string list: the group of strings that come just after a string in its file. key is the string's key",
  },
  open: {
    defaultMessage: "Open {key} in a new tab",
    id: "4/yX1xS1T6",
    description:
      "Icon link beside a string shown for context in the filtered string list. key is the string's key",
  },
  notTranslated: {
    defaultMessage: "Not translated",
    id: "aPoL1oA5xv",
    description:
      "In place of the translation of a string shown for context in the filtered string list, when it has none",
  },
});
