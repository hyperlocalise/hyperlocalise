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
    defaultMessage: "Not labelled",
    id: "4ZBBn7oM4F",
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
  today: {
    defaultMessage: "Today",
    id: "GoBvRLxlm2",
    description: "Content editor filter menu: period for the added and updated fields",
  },
  last7Days: {
    defaultMessage: "Last 7 days",
    id: "H1C/pel6x3",
    description: "Content editor filter menu: period for the added and updated fields",
  },
  last30Days: {
    defaultMessage: "Last 30 days",
    id: "48BHgVNRN4",
    description: "Content editor filter menu: period for the added and updated fields",
  },
  since: {
    defaultMessage: "Since {date}",
    id: "SKUA3umZj3",
    description: "Content editor filter menu: chosen period with a start and no end",
  },
  until: {
    defaultMessage: "Until {date}",
    id: "0ONQUQcDTK",
    description: "Content editor filter menu: chosen period with an end and no start",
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
