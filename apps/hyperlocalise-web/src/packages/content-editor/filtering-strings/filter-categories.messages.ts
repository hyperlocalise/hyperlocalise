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

export const contentEditorQueueFilterCategoryMessages = defineMessages({
  status: {
    id: "diSsizuk2p",
    defaultMessage: "Status",
    description: "Content editor filter menu category grouping string status filters",
  },
  any: {
    defaultMessage: "Any",
    id: "b+3V8X5PC9",
    description:
      "Content editor filter menu: option for any value of a field, such as any QA issue",
  },
  queries: {
    defaultMessage: "Queries",
    id: "Cj5snqxZaW",
    description: "Content editor filter menu: field for the kinds of open query a string has",
  },
  labels: {
    defaultMessage: "Labels",
    id: "6uZa6d2+OL",
    description: "Content editor filter menu: field for the labels a string has",
  },
  excludedLabels: {
    defaultMessage: "Excluded labels",
    id: "KwW/kdYwsV",
    description: "Content editor filter menu: field for the labels a string must not have",
  },
  noLabel: {
    defaultMessage: "No label",
    id: "jhuidDf69V",
    description: "Content editor filter menu: option for strings that have no label",
  },
  added: {
    defaultMessage: "Added",
    id: "3wddSGOb1Z",
    description: "Content editor filter menu: field for when a string was added",
  },
  updated: {
    defaultMessage: "Updated",
    id: "3dTKVVNpy0",
    description: "Content editor filter menu: field for when a string was updated",
  },
  noQaIssues: {
    defaultMessage: "No QA issues",
    id: "1cqujgD3EW",
    description: "Content editor filter menu: option for strings without QA issues",
  },
  withComments: {
    defaultMessage: "With comments",
    id: "ndyBQrSgT7",
    description: "Content editor filter menu: option for strings that have comments",
  },
  withoutComments: {
    defaultMessage: "Without comments",
    id: "SdGqaIJ7A8",
    description: "Content editor filter menu: option for strings that have no comments",
  },
  commentsContaining: {
    defaultMessage: "Containing “{text}”",
    id: "rtW/kASIAA",
    description:
      "Content editor filter menu: option for strings with a comment that contains the text. Also follows the field name, as in Comments: Containing “refund”",
  },
  searchComments: {
    defaultMessage: "Words in comments",
    id: "rGM8Bm0jMe",
    description:
      "Content editor filter menu: name and placeholder of the field that finds strings by the words in their comments",
  },
  repetitions: {
    defaultMessage: "Repetitions",
    id: "CHGrZHe5Pb",
    description:
      "Content editor filter menu: field for whether a string's source text appears more than once in the files on show",
  },
  repeated: {
    defaultMessage: "Repeated",
    id: "+TUZFnKCgV",
    description:
      "Content editor filter menu, under Repetitions: strings whose source text appears more than once",
  },
  notRepeated: {
    defaultMessage: "Not repeated",
    id: "dszLTFj0nz",
    description:
      "Content editor filter menu, under Repetitions: strings whose source text appears only once",
  },
  numbers: {
    defaultMessage: "Numbers",
    id: "B5JefaO8Fb",
    description:
      "Content editor filter menu: field for whether a string's source text is nothing but numbers, such as 1,200 or 25%",
  },
  onlyNumbers: {
    defaultMessage: "Only numbers",
    id: "+QBoBoJnPk",
    description:
      "Content editor filter menu, under Numbers: strings that have a number and no letters, such as 1,200 or 25%",
  },
  notOnlyNumbers: {
    defaultMessage: "Not only numbers",
    id: "q4nobbBUSU",
    description:
      "Content editor filter menu, under Numbers: every string that is not just a number, such as 10 kg or Page 2",
  },
  inlineTags: {
    defaultMessage: "Inline tags",
    id: "6QJF/hNVyc",
    description:
      "Content editor filter menu: field for whether a string's source text has formatting tags in it, such as <b> or a link",
  },
  withInlineTags: {
    defaultMessage: "Has inline tags",
    id: "aq1I1gcygF",
    description:
      "Content editor filter menu, under Inline tags: strings with a formatting tag in their source text",
  },
  withoutInlineTags: {
    defaultMessage: "No inline tags",
    id: "CJHYBt9rL7",
    description:
      "Content editor filter menu, under Inline tags: strings with no formatting tag in their source text",
  },
  anyOf: {
    defaultMessage: "any of",
    id: "wrXralj8wQ",
    description: "Between Labels and the chosen labels. Strings have at least one of them",
  },
  allOf: {
    defaultMessage: "all of",
    id: "/AttGEW7fw",
    description: "Between Labels and the chosen labels. Strings have every one of them",
  },
  activeFilter: {
    defaultMessage: "{field}: {value}",
    id: "2bEj2RBbuq",
    description: "One active filter in the text of the download dialog, as in Status: Approved",
  },
});
