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

export const qaFindingsTableMessages = defineMessages({
  linearIssueBadge: {
    defaultMessage: "Linear {identifier}",
    id: "PyUmYM5WEA",
    description:
      "Badge on a QA finding that was sent to Linear, with the number of its issue there",
  },
  query: {
    defaultMessage: "Query",
    id: "dNfXhcVXaU",
    description: "Label in a QA finding's details before the link to the query made from it",
  },
  linearIssue: {
    defaultMessage: "Linear issue",
    id: "s+yC80PD+i",
    description: "Label in a QA finding's details before the link to its issue in Linear",
  },
  jiraIssueBadge: {
    defaultMessage: "Jira {identifier}",
    id: "G/Ntdjzy8R",
    description: "Badge on a QA finding that was sent to Jira, with the number of its issue there",
  },
  jiraIssue: {
    defaultMessage: "Jira issue",
    id: "RUGwSQUwjx",
    description: "Label in a QA finding's details before the link to its issue in Jira",
  },
  project: {
    defaultMessage: "Project",
    id: "gIYL8jZILC",
    description: "QA findings table project column",
  },
  key: {
    defaultMessage: "Key",
    id: "5w2ioj6keh",
    description: "QA findings table key column",
  },
  locale: {
    defaultMessage: "Language",
    id: "kdQCxovSiw",
    description: "QA findings table locale column",
  },
  check: {
    defaultMessage: "Check",
    id: "zJxOt74NmI",
    description: "QA findings table check column",
  },
  source: {
    defaultMessage: "Source",
    id: "HP7ss/8W6n",
    description: "QA findings table source column",
  },
  target: {
    defaultMessage: "Target",
    id: "m5kE+dCKKR",
    description: "QA findings table target column",
  },
  openEditor: {
    defaultMessage: "Open editor",
    id: "i6eUIFDSYw",
    description: "QA findings open editor action",
  },
  selectAll: {
    defaultMessage: "Select all findings on this page",
    id: "iTVR7wwaLD",
    description: "QA findings select all checkbox label",
  },
  createIssues: {
    defaultMessage:
      "{count, plural, =0 {Create queries} one {Create # query} other {Create # queries}}",
    id: "oTF1gA9P7E",
    description: "Create issues from selected QA findings",
  },
  createIssuesPage: {
    defaultMessage: "Create queries for this page",
    id: "wmIV34AB9r",
    description: "Create issues for all findings on the current page",
  },
  promoteSuccess: {
    defaultMessage: "Created {created, plural, one {# query} other {# queries}} · linked {linked}",
    id: "oHRZikjyxW",
    description: "Toast after promoting QA findings to issues",
  },
  promoteError: {
    defaultMessage: "Couldn't create queries from findings.",
    id: "Q0q//qjlmJ",
    description: "Error promoting QA findings to issues",
  },
  shown: {
    defaultMessage: "Showing {shown} of {total}",
    id: "a6Zh+I8dIP",
    description: "QA findings pagination summary",
  },
  loadMore: {
    defaultMessage: "Load more",
    id: "xW6J7GYSs6",
    description: "Load more QA findings",
  },
  loadingMore: {
    defaultMessage: "Loading…",
    id: "p61/Ym5Dcy",
    description: "Loading more QA findings",
  },
  listLabel: {
    defaultMessage: "QA findings",
    id: "uUe5gZAbYA",
    description: "Accessible name of the QA findings list",
  },
  showFullText: {
    defaultMessage: "Show full text",
    id: "vcBauiHzmk",
    description: "QA findings list: show all of a long source and translation",
  },
  showLessText: {
    defaultMessage: "Show less",
    id: "UKEn7tAcEd",
    description: "QA findings list: shorten a long source and translation again",
  },
  file: {
    defaultMessage: "File",
    id: "YyLHTc5q2K",
    description: "QA finding details: the source file",
  },
  checked: {
    defaultMessage: "Checked",
    id: "DFW+jGh5uS",
    description: "QA finding details: when it was checked",
  },
  score: {
    defaultMessage: "Score",
    id: "ecZKnO1AUL",
    description: "QA finding details: what it costs in the score",
  },
  previousFinding: {
    defaultMessage: "Previous finding",
    id: "o4qJ85amcd",
    description: "QA finding details: button that shows the finding above in the list",
  },
  undoFor: {
    defaultMessage: "Undo for {key}",
    id: "EAKjiP/7qk",
    description:
      "QA review: name of the Undo button on a finding that was just ignored or removed; key is the string's key",
  },
  nextFinding: {
    defaultMessage: "Next finding",
    id: "Ci8MvLneRz",
    description: "QA finding details: button that shows the finding below in the list",
  },
  closeDetails: {
    defaultMessage: "Close details",
    id: "CV+1GeGPyQ",
    description: "QA finding details: button that closes the panel",
  },
  position: {
    defaultMessage: "{position} of {count}",
    id: "/NoOIiitaX",
    description: "QA finding details: place of the finding in the loaded list",
  },
  detailsLabel: {
    defaultMessage: "Finding details",
    id: "B/808gr50o",
    description: "QA finding details: name of the panel for screen readers",
  },
  checkSetting: {
    defaultMessage: "Check setting",
    id: "fP2O2W6Upg",
    description: "QA finding details: title of the card with the level of the finding's check",
  },
  checkSettingLocale: {
    defaultMessage: "Level set for {language}",
    id: "obw1uFmJS7",
    description: "QA finding details: the check has its own level in this language",
  },
  checkSettingAll: {
    defaultMessage: "Same level for all languages",
    id: "EsRWNp6lXj",
    description: "QA finding details: the check has one level for every language",
  },
  changeSetting: {
    defaultMessage: "Change setting",
    id: "0RovhZD2hb",
    description: "QA finding details: button that opens the QA settings at this check",
  },
  settingOff: {
    defaultMessage: "Off",
    id: "uI9uBFN1JB",
    description: "QA finding details: the check is turned off, from the next scan",
  },
  settingWarning: {
    defaultMessage: "Warning",
    id: "Ykn0ghJOSv",
    description: "QA finding details: check level",
  },
  settingBlocking: {
    defaultMessage: "Blocking",
    id: "1AyvbbxW/R",
    description: "QA finding details: check level",
  },
  settingMustFix: {
    defaultMessage: "Must fix",
    id: "UyaOfAEJZP",
    description: "QA finding details: check level",
  },
});
