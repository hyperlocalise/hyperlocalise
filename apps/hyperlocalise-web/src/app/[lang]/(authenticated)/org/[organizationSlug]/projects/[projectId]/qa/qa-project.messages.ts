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

export const qaProjectMessages = defineMessages({
  title: {
    defaultMessage: "Translation QA",
    id: "TaVUffauIB",
    description: "Project QA page title",
  },
  run: {
    defaultMessage: "Run QA check",
    id: "i/EBft9uxG",
    description: "Project QA run button",
  },
  runInProgress: {
    defaultMessage: "A QA scan is already running. Results will refresh when it finishes.",
    id: "RYm+Dvvove",
    description: "Project QA concurrent scan response",
  },
  viewLastCompleted: {
    defaultMessage: "View last completed scan",
    id: "av7mTiSfb9",
    description: "Project QA action after a failed scan",
  },
  running: {
    defaultMessage: "Running…",
    id: "Xe3fwkVyh6",
    description: "Project QA run in progress",
  },
  schedule: {
    defaultMessage: "Daily scan",
    id: "k+eA3j0O+p",
    description: "Project QA daily schedule toggle",
  },
  unsupported: {
    defaultMessage: "QA reports run on native projects. Provider jobs are not scanned here.",
    id: "m8NpAC200k",
    description: "Project QA unsupported provider message",
  },
  empty: {
    defaultMessage: "No scan yet. Run a QA check to list translation issues.",
    id: "5pj50ZtP7a",
    description: "Project QA empty state",
  },
  noFindings: {
    defaultMessage: "No issues in this scan.",
    id: "mfdI/BnSCm",
    description: "Project QA zero findings",
  },
  segments: {
    defaultMessage: "Strings scanned",
    id: "nZSEzNGZY8",
    description: "Project QA segment count label",
  },
  errors: {
    defaultMessage: "Errors",
    id: "qz4n/WYI/r",
    description: "Project QA error count label",
  },
  warnings: {
    defaultMessage: "Warnings",
    id: "0A0B8c6FRK",
    description: "Project QA warning count label",
  },
  lastRun: {
    defaultMessage: "Last run",
    id: "m645TvmZkL",
    description: "Project QA last run label",
  },
  locale: {
    defaultMessage: "Language",
    id: "IwHA+SltnY",
    description: "Project QA locale filter",
  },
  allLocales: {
    defaultMessage: "All languages",
    id: "f9/8SZeLVB",
    description: "Project QA all locales filter",
  },
  check: {
    defaultMessage: "Check",
    id: "4u1PmCjhti",
    description: "Project QA check type column",
  },
  allChecks: {
    defaultMessage: "All checks",
    id: "xQDNaOICNp",
    description: "Project QA all checks filter",
  },
  key: {
    defaultMessage: "Key",
    id: "bnIBIPeVFP",
    description: "Project QA key column",
  },
  source: {
    defaultMessage: "Source",
    id: "X+udgIpkfB",
    description: "Project QA source column",
  },
  target: {
    defaultMessage: "Target",
    id: "+teevJ7asc",
    description: "Project QA target column",
  },
  openEditor: {
    defaultMessage: "Open in editor",
    id: "M8XELItknC",
    description: "Project QA finding editor link",
  },
  loadError: {
    defaultMessage: "Couldn't load QA reports.",
    id: "D3mRukrXUM",
    description: "Project QA load error",
  },
  runError: {
    defaultMessage: "Couldn't start the QA scan.",
    id: "YioTlHkqq1",
    description: "Project QA run error",
  },
  runStarted: {
    defaultMessage: "QA scan started.",
    id: "vxm9RJy+2w",
    description: "Project QA run success toast",
  },
  scanInProgress: {
    defaultMessage: "Scan in progress. Findings appear when it finishes.",
    id: "qg9c/jOJZY",
    description: "Project QA in-progress empty findings",
  },
  scheduleSaved: {
    defaultMessage: "Schedule updated.",
    id: "AgRRIfivV1",
    description: "Project QA schedule save toast",
  },
  history: {
    defaultMessage: "Recent scans",
    id: "CxIXwEUku/",
    description: "Project QA run history heading",
  },
  triggerManual: {
    defaultMessage: "Manual",
    id: "y430vZKHp5",
    description: "Project QA manual trigger label",
  },
  triggerScheduled: {
    defaultMessage: "Scheduled",
    id: "uXvES3jNQD",
    description: "Project QA scheduled trigger label",
  },
  loadMore: {
    defaultMessage: "Load more",
    id: "RcSX5Vc4DS",
    description: "Project QA load more findings",
  },
  loadingMore: {
    defaultMessage: "Loading…",
    id: "TqMzymk92f",
    description: "Project QA loading more findings",
  },
  findingsShown: {
    defaultMessage: "Showing {shown} of {total}",
    id: "iQ+Qd5bwId",
    description: "Project QA findings pagination count",
  },
  olderScanBanner: {
    defaultMessage: "You are viewing the scan from {date}, not the latest one.",
    id: "hzctviyEHQ",
    description: "Project QA banner shown while an older scan is selected",
  },
  openSettings: {
    defaultMessage: "QA settings",
    id: "Kf7G83Gtzj",
    description: "Project QA button that opens the check settings dialog",
  },
  settingsDescription: {
    defaultMessage:
      "Choose which checks run and how strict they are. Changes apply to the next scan and to the editor.",
    id: "TVGb1bgxbG",
    description: "Project QA check settings dialog description",
  },
  qualityScore: {
    defaultMessage: "Quality score",
    id: "y2u7doaXXd",
    description: "Project QA settings: switch that turns on MQM quality scoring",
  },
  qualityScoreHelp: {
    defaultMessage:
      "Score each scan out of 100 with MQM. Every finding is an error with a type and a severity, and costs points per source word: neutral 0, minor 1, major 5, critical 25. Reviewers can mark errors in a translation themselves and change a finding's type or severity; the score updates at once. A language passes when it reaches the threshold and has no critical error. Run QA steps in workflows pass or fail on this score.",
    id: "TwmdWkBj1D",
    description: "Project QA settings: help text for MQM quality scoring",
  },
  qualityDomainHelp: {
    defaultMessage:
      "Medical, legal and financial content always asks for human review in workflows, holds the quality estimate to a higher threshold, and tells the estimator which mistakes matter most.",
    id: "OQGKHGhNJL",
    description: "Project QA settings: help text for the content domain control",
  },
  penaltyLabel: {
    defaultMessage: "Penalty for {check}",
    id: "4P8Gr7Fd41",
    description: "Project QA settings: accessible label for a check's MQM penalty control",
  },
  exportScorecard: {
    defaultMessage: "Export scorecard",
    id: "WV8wPPAKVg",
    description: "Project QA overview: downloads the scan's quality scorecard as a CSV file",
  },
  exportingScorecard: {
    defaultMessage: "Preparing the scorecard",
    id: "JXvqtzh0iA",
    description: "Project QA overview: the scorecard CSV is being prepared",
  },
  scorecardExportFailed: {
    defaultMessage: "Couldn't export the scorecard. Try again.",
    id: "sRoS3Sh1Si",
    description: "Toast when the QA scorecard CSV could not be prepared",
  },
  pageDescription: {
    defaultMessage: "Find and fix translation errors before they ship.",
    id: "CsdakfPKOF",
    description: "Project QA page description under its title",
  },
});
