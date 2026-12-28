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

export const evalListMessages = defineMessages({
  title: {
    defaultMessage: "Evals",
    id: "99BblZh7gO",
    description: "Title of the page that lists evals",
  },
  newEval: {
    defaultMessage: "New eval",
    id: "cSuHHL3VlU",
    description: "Button that opens the New eval dialog",
  },
  loadFailed: {
    defaultMessage: "Couldn't load the evals",
    id: "4Wdbcp4kz1",
    description: "Shown when the list of evals didn't load",
  },
  emptyTitle: {
    defaultMessage: "Find out which AI translates best for you",
    id: "lasUQQHsRE",
    description: "Title of the empty list of evals",
  },
  emptyDescription: {
    defaultMessage:
      "An eval translates strings your team has approved with two models or prompts, and shows which one did better.",
    id: "8+Mi75YOHi",
    description: "Text of the empty list of evals",
  },
  name: {
    defaultMessage: "Eval",
    id: "AC3jcgWgdh",
    description: "Column with the versions an eval compared",
  },
  strings: {
    defaultMessage: "Strings",
    id: "YmA3Qvnzoz",
    description: "Column with the strings an eval used",
  },
  result: {
    defaultMessage: "Result",
    id: "BEZsZ7nxlq",
    description: "Column with the result of an eval",
  },
  started: {
    defaultMessage: "Started",
    id: "/pbnuC7t7b",
    description: "Column with when an eval started",
  },
  versus: {
    defaultMessage: "{candidate} vs. {baseline}",
    id: "RjV84z/IMO",
    description: "Name of an eval: the new version compared with the current one",
  },
  stringCount: {
    defaultMessage: "{count, plural, one {# string} other {# strings}}",
    id: "KnOxefbWcK",
    description: "How many strings an eval uses",
  },
  project: {
    defaultMessage: "Project",
    id: "aXzPQ8NOvR",
    description: "Column of the evals: the project whose translations they compare",
  },
  language: {
    defaultMessage: "Language",
    id: "1/tJ6oHhTE",
    description: "Column of the evals: the language they translate into",
  },
});
