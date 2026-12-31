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
export const qaMessages = defineMessages({
  findings: {
    defaultMessage: "Issues",
    id: "AKmzbkcYVX",
    description: "QA review: findings",
  },
  settings: {
    defaultMessage: "Check settings",
    description: "QA review: settings",
    id: "7mkm3YXe+D",
  },
  projects: {
    defaultMessage: "Projects",
    description: "QA review: projects",
    id: "Wo7BO2CWj+",
  },
  language: {
    defaultMessage: "Language",
    description: "QA review: language",
    id: "Zl5aU8sAfv",
  },
  severity: {
    defaultMessage: "Severity",
    description: "QA review: severity",
    id: "YYD0d/Eree",
  },
  status: {
    defaultMessage: "Review status",
    description: "QA review: status",
    id: "K5SlyYYy6s",
  },
  all: { defaultMessage: "All", description: "QA review: all", id: "tlfeFkqvA8" },
  open: { defaultMessage: "Open", description: "QA review: open", id: "2SMlb/eaxa" },
  ignored: {
    defaultMessage: "Ignored",
    description: "QA review: ignored",
    id: "rK4mJieBAr",
  },
  resolved: {
    defaultMessage: "Fixed",
    description: "QA review: resolved",
    id: "ACTAy3p5p3",
  },
  error: { defaultMessage: "Error", description: "QA review: error", id: "UgpzwX+27K" },
  warning: {
    defaultMessage: "Warning",
    description: "QA review: warning",
    id: "yV7FDK28Bk",
  },
  loading: {
    defaultMessage: "Loading QA results\u2026",
    description: "QA review: loading",
    id: "mvMvqeOkdF",
  },
  loadError: {
    defaultMessage: "Couldn't load QA results. Try again to see the current state.",
    description: "QA review: loadError",
    id: "RFuj5DfS0r",
  },
  clean: {
    defaultMessage: "No issues found by the completed checks.",
    description: "QA review: clean",
    id: "u3BZBQaICF",
  },
  searchFindings: {
    defaultMessage: "Search QA issues",
    id: "SD9pWU1S0a",
    description: "QA review: accessible label of the search field above the findings",
  },
  searchFindingsPlaceholder: {
    defaultMessage: "Search keys and text",
    id: "YkPEk8fC7N",
    description: "QA review: placeholder of the search field above the findings",
  },
  review: {
    defaultMessage: "Fix in editor",
    description: "QA review: open the translation in the editor to fix the finding",
    id: "q04Mtm8DKj",
  },
  ignore: { defaultMessage: "Ignore", description: "QA review: ignore", id: "H1kAb9fqeL" },
  undo: { defaultMessage: "Reopen issue", description: "QA review: undo", id: "jIraPn5KsN" },
  reason: {
    defaultMessage: "Reason for ignoring",
    description: "QA review: reason",
    id: "+5xuW3RZ6g",
  },
  ignoreHelp: {
    defaultMessage:
      "Applies only to this translation and check. Changes to the text or check will require review again.",
    description: "QA review: ignoreHelp",
    id: "7bsA3fdcWa",
  },
  saveIgnore: {
    defaultMessage: "Ignore issue",
    id: "IFJTkSSmtW",
    description: "QA review: saveIgnore",
  },
  cancel: { defaultMessage: "Cancel", description: "QA review: cancel", id: "HiDbEs7qe/" },
  reviewError: {
    defaultMessage: "Couldn't update this issue. Try again.",
    id: "QNQwqt67Gx",
    description: "QA review: reviewError",
  },
  snapshot: {
    defaultMessage:
      "Results are from the selected scan. After editing translations, run a scan to verify fixes.",
    description: "QA review: snapshot",
    id: "ddiUpCdAfL",
  },
  coverage: {
    defaultMessage: "Checks included",
    description: "QA review: coverage",
    id: "rC0aFF7mAf",
  },
  coverageHelp: {
    defaultMessage:
      "Scans and the editor use the same format, placeholder, ICU, length, spelling, glossary and guideline checks. Warnings flag an issue; errors also block saving and approving in the editor.",
    description: "QA review: coverageHelp",
    id: "tkvPfaR9Sq",
  },
  showWhitespace: {
    defaultMessage: "Show spaces",
    description: "QA finding card action to show spaces, tabs and line breaks as markers",
    id: "iP04ulaRdB",
  },
  whitespaceNbsp: {
    defaultMessage:
      "The translation drops {count, plural, one {a non-breaking space} other {# non-breaking spaces}} the source uses to keep words on one line, such as a number and its unit.",
    description:
      "QA finding: the translation has fewer non-breaking spaces than the source. count is how many are missing.",
    id: "iTZsf9zDK/",
  },
  whitespaceNbspAdded: {
    defaultMessage:
      "The translation adds a non-breaking space, which its language often needs, such as before a currency sign. New scans no longer flag this.",
    description:
      "QA finding from an older scan: the translation has more non-breaking spaces than the source, which newer scans accept",
    id: "opgD8FCarz",
  },
  whitespaceLeading: {
    defaultMessage: "The spaces at the start differ from the source.",
    description: "QA finding: leading whitespace in the translation differs from the source",
    id: "TzjdqS0PA4",
  },
  whitespaceTrailing: {
    defaultMessage: "The spaces at the end differ from the source.",
    description: "QA finding: trailing whitespace in the translation differs from the source",
    id: "18HIjOM1rM",
  },
  nbsp: {
    defaultMessage: "Non-breaking space",
    description: "QA review: visible non-breaking space mark",
    id: "0JaRog7D2n",
  },
  source: { defaultMessage: "Source", description: "QA review: source", id: "dHRuF7Xzja" },
  target: {
    defaultMessage: "Translation",
    description: "QA review: target",
    id: "F4ydZZnW5B",
  },
  emptyText: {
    defaultMessage: "Empty translation",
    description: "QA review: emptyText",
    id: "9S+GXjvIOY",
  },
  createIssue: {
    defaultMessage: "Create query",
    id: "blPXdaR63Q",
    description: "QA review: createIssue",
  },
  select: {
    defaultMessage: "Select {key}, {locale}, {check}",
    description: "QA review: select",
    id: "xqyGtroaKn",
  },
  createSelected: {
    defaultMessage: "Create queries ({count})",
    id: "lTHPhGClBU",
    description: "QA review: createSelected",
  },
  more: { defaultMessage: "Load more", description: "QA review: more", id: "2jbudFIi5U" },
  shown: {
    defaultMessage: "Showing {shown} of {total} issues",
    id: "2SWV6RpkQL",
    description: "QA review: shown",
  },
  scheduleError: {
    defaultMessage: "Couldn't update the schedule. Try again.",
    description: "QA review: scheduleError",
    id: "lKWIncOb9w",
  },
  guidelineCheckHelp: {
    defaultMessage:
      "Checked in the editor while you translate and in project QA scans when turned on. Warnings do not block saving. An error asks the translator to confirm before saving when the editor has already reported it. Each check counts toward your weekly guideline allowance; a cache hit is not billed. A flagged row stays a short warning until you choose Explain, which spends AI credit. If a scan hits the allowance, skips a translation that is too long to check, or the checker stops, it keeps issues it already saved, leaves older guideline issues open, and notes that guideline checks were incomplete.",
    id: "mbKRBbGZcG",
    description: "Help for the guideline QA check in the editor and scans",
  },
  qualityEstimateHelp: {
    defaultMessage:
      "In project QA scans, AI reviews every translated string the way an MQM reviewer would: it marks each error's words with a dimension and severity, and scores the string from 0 to 100. Each marked error becomes an issue that counts toward the quality score. A string scored below the project's estimation threshold with no marked error gets one issue for the whole string. Unchanged strings reuse their earlier review. If the estimator stops part-way, older estimate issues stay open and the scan notes that estimates were incomplete.",
    id: "7tceAdLX4X",
    description: "Help for the quality estimate QA check in project settings",
  },
  explainError: {
    defaultMessage: "Couldn't explain this issue. Try again.",
    id: "rMI7BPt4O8",
    description: "QA finding card error when on-demand guideline reasoning fails",
  },
  warningBehavior: {
    defaultMessage: "Warning: show the issue and allow saving.",
    description: "QA warning behavior",
    id: "UTk9vb74bY",
  },
  errorBehavior: {
    defaultMessage: "Error: ask the translator to confirm before saving or approving.",
    description: "QA error behavior",
    id: "4N+2slujci",
  },
  linkedIssue: {
    defaultMessage: "Query {identifier}",
    id: "pR4NcRh7Bt",
    description: "QA review: linkedIssue",
  },
  errorsFilter: {
    defaultMessage: "Errors",
    description: "QA findings severity filter option for errors",
    id: "F1mswDK3dN",
  },
  warningsFilter: {
    defaultMessage: "Warnings",
    description: "QA findings severity filter option for warnings",
    id: "/HrhRXll0S",
  },
  filterFindings: {
    defaultMessage: "Filter QA issues",
    id: "VJaQZlXPjD",
    description: "Tooltip and accessible label for the QA findings filter menu button",
  },
  resultCount: {
    defaultMessage: "{count, plural, one {# issue} other {# issues}}",
    id: "ZvXQZTJ8im",
    description: "QA count of findings that match the current filters",
  },
  selectAllOpen: {
    defaultMessage: "Select all open ({count})",
    description: "QA checkbox label to select every loaded open finding",
    id: "pJZlD9A8hJ",
  },
  ignoreBecause: {
    defaultMessage: "Ignore because",
    description: "QA ignore menu heading above preset reasons",
    id: "+PjGZL4Kq1",
  },
  ignoreFalsePositive: {
    defaultMessage: "Not a real issue",
    description: "QA preset reason for ignoring a false positive finding",
    id: "EqTEhbXnWU",
  },
  ignoreIntentional: {
    defaultMessage: "Intentional for this market",
    description: "QA preset reason for ignoring a deliberate translation choice",
    id: "xOytcDysjb",
  },
  ignoreBrandTerm: {
    defaultMessage: "Brand or product term",
    description: "QA preset reason for ignoring a brand or product name",
    id: "OYdZN+Q8q4",
  },
  ignoreOther: {
    defaultMessage: "Other reason\u2026",
    description: "QA ignore menu item that asks for a custom reason",
    id: "d8ajNV4LOu",
  },
  needsRecheckBadge: {
    defaultMessage: "Needs recheck",
    description: "QA badge for a finding whose translation changed after the scan",
    id: "CGzpmDlpq3",
  },
  checkOff: {
    defaultMessage: "Off",
    description: "QA settings option that turns a check off",
    id: "c0ch1EgIn0",
  },
  bulkIgnoring: {
    defaultMessage: "Ignoring QA issues",
    id: "KKHMFRlBhJ",
    description: "QA label beside the count while several findings are being ignored",
  },
  bulkIgnoredPartial: {
    defaultMessage:
      "{succeeded, number} of {total, plural, one {# issue} other {# issues}} ignored. The rest are still selected.",
    id: "OjN3EWdcQ0",
    description: "QA toast when only some of the selected findings could be ignored",
  },
  bulkIgnoreStopped: {
    defaultMessage:
      "Stopped. {succeeded, number} of {total, plural, one {# issue} other {# issues}} ignored.",
    id: "AqTRa2hmre",
    description: "QA toast after the person stops ignoring findings part way",
  },
  bulkIgnoreFailed: {
    defaultMessage:
      "{count, plural, one {Couldn't ignore # issue} other {Couldn't ignore # issues}}",
    id: "JePBYMj5lb",
    description: "QA toast when none of the selected findings could be ignored",
  },
  bulkPromoting: {
    defaultMessage: "Creating queries",
    id: "8dFBjp8B+0",
    description: "QA label beside the count while issues are created from several findings",
  },
  bulkPromoted: {
    defaultMessage:
      "{count, plural, one {Created a query from # issue} other {Created queries from # issues}}",
    id: "HdmFq1uoAr",
    description: "QA toast after creating issues from several findings at once",
  },
  bulkPromotedPartial: {
    defaultMessage:
      "Queries created from {succeeded, number} of {total, plural, one {# issue} other {# issues}}. The rest are still selected.",
    id: "guaZxAi5Qy",
    description: "QA toast when issues could be created from only some of the selected findings",
  },
  bulkPromoteStopped: {
    defaultMessage:
      "Stopped. Queries created from {succeeded, number} of {total, plural, one {# issue} other {# issues}}.",
    id: "w4+oqzbASs",
    description: "QA toast after the person stops creating issues from findings part way",
  },
  bulkIgnored: {
    defaultMessage: "{count, plural, one {Ignored # issue} other {Ignored # issues}}",
    id: "sO6xemyzpF",
    description: "QA toast after ignoring several findings at once",
  },
  ignoreSelected: {
    defaultMessage: "Ignore ({count})",
    description: "QA bulk action to ignore the selected findings",
    id: "P3DM5+MVCF",
  },
  hideWhitespace: {
    defaultMessage: "Hide spaces",
    description: "QA finding card action to hide whitespace markers",
    id: "Bpacu25hhF",
  },
  exportCsv: {
    defaultMessage: "CSV",
    description: "QA export menu option to download findings as a CSV file",
    id: "7PmOgXstXs",
  },
  exportXlsx: {
    defaultMessage: "XLSX",
    description: "QA export menu option to download findings as an Excel XLSX workbook",
    id: "kgNviyEy95",
  },
});
