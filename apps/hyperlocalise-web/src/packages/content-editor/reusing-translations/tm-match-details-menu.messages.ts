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

export const tmMatchDetailsMessages = defineMessages({
  trigger: {
    defaultMessage: "Match details",
    id: "ZwBitJXn24",
    description:
      "Name of the button above translation memory matches that opens a menu to choose which details each match shows",
  },
  group: {
    defaultMessage: "Show on each match",
    id: "8a35ySOhdj",
    description:
      "Heading of the menu that chooses which details each translation memory match shows",
  },
  source: {
    defaultMessage: "Source text",
    id: "VzdA7AyhCt",
    description: "Menu checkbox: show the source text of each translation memory match",
  },
  memory: {
    defaultMessage: "Translation memory",
    id: "OyDa06dO4H",
    description:
      "Menu checkbox: show the name of the translation memory that each match comes from",
  },
  kind: {
    defaultMessage: "Kind of match",
    id: "Ws+yQWpav5",
    description:
      "Menu checkbox: show whether each translation memory match is a context match or a fuzzy match",
  },
  penalty: {
    defaultMessage: "Match penalty",
    id: "OKp3v+3aBK",
    description:
      "Menu checkbox: show how many percentage points a penalty took off a translation memory match's score",
  },
  adapted: {
    defaultMessage: "Updated numbers and tags",
    id: "HY1BIqH9+6",
    description:
      "Menu checkbox: show a note on translation memory matches that got the string's own numbers, tags, placeholders or links",
  },
  person: {
    defaultMessage: "Who approved or added it",
    id: "+bvFhASIfs",
    description:
      "Menu checkbox: show the name of the person who approved or added each translation memory match",
  },
  project: {
    defaultMessage: "Project",
    id: "KQ1wsrLrbA",
    description: "Menu checkbox: show the project that each translation memory match comes from",
  },
  changed: {
    defaultMessage: "Last changed",
    id: "M7ZRfsbN/Y",
    description: "Menu checkbox: show the date each translation memory match last changed",
  },
});
