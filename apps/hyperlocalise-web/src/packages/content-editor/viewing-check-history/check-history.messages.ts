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

export const contentEditorQaHistoryMessages = defineMessages({
  title: {
    defaultMessage: "History",
    id: "gIuahWs3P3",
    description: "Heading of the QA history section in the editor's QA tab",
  },
  filterLabel: {
    defaultMessage: "Show",
    id: "m5Q0gqJRfX",
    description: "Accessible label for the filter on the QA history list",
  },
  filterAll: {
    defaultMessage: "All",
    id: "ZuHKa0BdB1",
    description: "QA history filter option that shows every event",
  },
  filterIssues: {
    defaultMessage: "Issues",
    id: "TF8VVcppZi",
    description: "QA history filter option that shows only scans and saves that found issues",
  },
  filterReviews: {
    defaultMessage: "Reviews",
    id: "LuYfLgBICh",
    description: "QA history filter option that shows ignored issues and saves past warnings",
  },
  loading: {
    defaultMessage: "Loading QA history…",
    id: "U5kMiPS4R3",
    description: "Shown while the QA history of a string loads",
  },
  loadError: {
    defaultMessage: "Couldn't load QA history.",
    id: "Tb+cWhv3xN",
    description: "Error shown when the QA history of a string fails to load",
  },
  loadMore: {
    defaultMessage: "Show older",
    id: "eECguL/9bA",
    description: "Button that loads older QA history",
  },
  empty: {
    defaultMessage: "No QA scans or checked saves for this string yet.",
    id: "uW76D6if6v",
    description: "Empty state of the QA history of a string",
  },
  olderNotLoaded: {
    defaultMessage: "Older checks aren’t loaded yet.",
    id: "wspqSJRGmZ",
    description:
      "In a string's check history, below the message that none of the loaded checks match the filter",
  },
  currentVersion: {
    defaultMessage: "Current version",
    id: "cSdKyGk38O",
    description: "Label on the newest translation version in the QA history",
  },
  earlierVersion: {
    defaultMessage: "Earlier version",
    id: "3JNY/AI2IE",
    description: "Label on an older translation version in the QA history",
  },
  versionBy: {
    defaultMessage: "{actor}, {date}",
    id: "OigtBNK2jd",
    description: "Who wrote a translation version and when, in the QA history",
  },
  beforeVersions: {
    defaultMessage: "Before recorded versions",
    id: "3ODu+moqV6",
    description: "Heading for QA scans that ran before the oldest translation version on record",
  },
  olderVersions: {
    defaultMessage: "Older versions",
    id: "A5mnlY84G0",
    description:
      "Heading for QA scans of older translation versions, whose text the plan doesn't show",
  },
  emptyText: {
    defaultMessage: "(empty)",
    id: "2YvDMu9eUZ",
    description: "Shown in place of an empty translation in the QA history",
  },
  sourceScheduled: {
    defaultMessage: "Daily scan",
    id: "CyAnZjuuAx",
    description: "Name of a QA scan that ran on the project's schedule",
  },
  sourceManual: {
    defaultMessage: "Manual scan",
    id: "jzeAw11WOV",
    description: "Name of a QA scan someone started by hand",
  },
  sourceWorkflow: {
    defaultMessage: "Workflow scan",
    id: "FJcx9FT7l6",
    description: "Name of a QA scan started by a workflow",
  },
  sourceAgent: {
    defaultMessage: "Agent scan",
    id: "oFRNdyd0B5",
    description: "Name of a QA scan started by an AI agent",
  },
  runPassed: {
    defaultMessage: "{source} passed",
    id: "n6PfScgHNj",
    description: "A QA scan found no issues on the string. {source} is the scan's name",
  },
  runIssues: {
    defaultMessage: "{source} found {count, plural, one {# issue} other {# issues}}",
    id: "9RTFKwhA6E",
    description: "A QA scan found issues on the string. {source} is the scan's name",
  },
  runNotCheckedScope: {
    defaultMessage: "{source} did not cover this string",
    id: "VlVdWJfk8L",
    description: "A QA scan was limited to other files or languages",
  },
  runNotCheckedFailed: {
    defaultMessage: "{source} couldn't check this string",
    id: "Yp6eKVSSWa",
    description: "A QA scan ran out of time or failed on this string",
  },
  runNotCheckedNew: {
    defaultMessage: "{source} ran before this string existed",
    id: "bDya8Xm5Lu",
    description: "A QA scan ran before the string was added",
  },
  runRepeats: {
    defaultMessage:
      "Same result in {count, plural, one {# earlier scan} other {# earlier scans}} since {date}",
    id: "TM33Y4XXwT",
    description: "Several QA scans in a row found the same thing; they are folded into one entry",
  },
  findingIgnored: {
    defaultMessage: "Ignored",
    id: "Yk4lQJSX8k",
    description: "Badge on a QA issue a reviewer ignored",
  },
  findingResolved: {
    defaultMessage: "Resolved",
    id: "/8f9bRUowJ",
    description: "Badge on a QA issue a later scan no longer found",
  },
  saveNotChecked: {
    defaultMessage: "Saved without a QA check",
    id: "ayH2WcXOS1",
    description: "A translation version was written without QA, for example by an import",
  },
  savePassed: {
    defaultMessage: "Checks passed on save",
    id: "4+MncTItFU",
    description: "A translation version passed the QA checks when it was saved",
  },
  saveIssues: {
    defaultMessage: "Saved with {count, plural, one {# issue} other {# issues}}",
    id: "owDMwDDE8P",
    description: "A translation version was saved while QA checks reported issues",
  },
  saveOverridden: {
    defaultMessage: "Saved anyway past {count, plural, one {# issue} other {# issues}}",
    id: "oAO9RBj3zN",
    description: "Someone chose to save a translation despite QA warnings",
  },
  jobPassed: {
    defaultMessage: "Translation job: format checks passed",
    id: "R+Wku9wPRt",
    description: "A translation job wrote this version and its format checks passed",
  },
  jobIssues: {
    defaultMessage: "Translation job: {count, plural, one {# issue} other {# issues}}",
    id: "5d8W/Tjh3E",
    description: "A translation job wrote this version and its checks reported issues",
  },
  reviewIgnored: {
    defaultMessage: "{reviewer} ignored {check}",
    id: "om14pVJzY3",
    description: "A reviewer ignored a QA issue. {check} is the check's name",
  },
  someone: {
    defaultMessage: "Someone",
    id: "zcgjVQSW6C",
    description: "Stands in for a person whose name is unknown in the QA history",
  },
  ignoreReason: {
    defaultMessage: "Reason: {reason}",
    id: "JT8GuMsHzG",
    description: "Why a reviewer ignored a QA issue",
  },
});
