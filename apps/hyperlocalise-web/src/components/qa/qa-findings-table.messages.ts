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
  sectionCount: {
    defaultMessage: "{count, plural, one {# finding} other {# findings}}",
    id: "SPUG3erIw5",
    description: "Number of findings in a QA issue-type group",
  },
  ignoreSection: {
    defaultMessage: "Ignore all ({count})",
    id: "h5owGWIK5v",
    description: "QA action to ignore every open finding in one issue-type group",
  },
  toggleSection: {
    defaultMessage: "Show or hide {check} findings",
    id: "zZPgO/cyLN",
    description: "Accessible label of the button that collapses a QA issue-type group",
  },
  toggleRow: {
    defaultMessage: "Show or hide details for {key}",
    id: "ZA5sM0wJbA",
    description: "Accessible label of the button that expands one QA findings row",
  },
  issue: {
    defaultMessage: "Issue",
    id: "YH1iII6uB9",
    description: "QA findings list column heading for what the check found",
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
});
