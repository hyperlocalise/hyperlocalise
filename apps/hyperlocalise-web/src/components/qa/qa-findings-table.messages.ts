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
    defaultMessage: "Locale",
    id: "D6zHBNwwDM",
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
      "{count, plural, =0 {Create issues} one {Create # issue} other {Create # issues}}",
    id: "odbevaPvBa",
    description: "Create issues from selected QA findings",
  },
  createIssuesPage: {
    defaultMessage: "Create issues for this page",
    id: "a/ZzE1agR3",
    description: "Create issues for all findings on the current page",
  },
  promoteSuccess: {
    defaultMessage: "Created {created, plural, one {# issue} other {# issues}} · linked {linked}",
    id: "bqq6gG/5A4",
    description: "Toast after promoting QA findings to issues",
  },
  promoteError: {
    defaultMessage: "Could not create issues from findings.",
    id: "hQ6Smvxtjf",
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
  toggleRow: {
    defaultMessage: "Show or hide details for {key}",
    id: "ZA5sM0wJbA",
    description: "Accessible label of the button that expands one QA findings row",
  },
  issueCount: {
    defaultMessage: "{count, plural, one {# finding} other {# findings}}",
    id: "mpZGGuhrNd",
    description: "QA findings list: how many findings match the filters",
  },
  listLabel: {
    defaultMessage: "QA findings",
    id: "uUe5gZAbYA",
    description: "Accessible name of the QA findings list",
  },
  sourceToTarget: {
    defaultMessage: "{source} → {target}",
    id: "r25/LDFJ9n",
    description: "QA findings row: the source text, an arrow, then its translation",
  },
  rowPoints: {
    defaultMessage: "−{points}",
    id: "NYzkCWAIaA",
    description: "QA findings row: points the string's open findings cost in the quality score",
  },
  moreFindings: {
    defaultMessage: "+{count} more",
    id: "AAgQCx2CD3",
    description: "QA findings row: how many more findings the same string has",
  },
  selectRow: {
    defaultMessage: "Select findings for {key}",
    id: "Av1VSeJAzF",
    description: "Accessible label of the checkbox that selects every open finding of one string",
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
  findingIgnored: {
    defaultMessage: "Finding ignored",
    id: "6H4pjsUqcZ",
    description: "QA review: toast after one finding is ignored, with an Undo action",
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
