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

export const qaScanMessages = defineMessages({
  retry: { defaultMessage: "Try again", description: "QA review: retry", id: "iw+g54qR1v" },
  scanFailed: {
    defaultMessage: "QA scan failed",
    description: "QA scan failure heading",
    id: "GhoCtaHiLJ",
  },
  failureQueue: {
    defaultMessage: "Couldn't start the scan.",
    description: "QA scan could not be queued",
    id: "5IQawBSifX",
  },
  failureStale: {
    defaultMessage: "The scan stopped responding before it finished.",
    description: "QA scan timed out",
    id: "WBb1kW3Nz2",
  },
  failureProcessing: {
    defaultMessage: "The scan stopped while checking translations.",
    description: "QA scan processing failed",
    id: "dhHPq13vex",
  },
  failureFinalization: {
    defaultMessage: "The checks finished, but the report couldn't be saved.",
    description: "QA report finalization failed",
    id: "YPGVdlMr20",
  },
  failureUnknown: {
    defaultMessage: "The scan stopped unexpectedly.",
    description: "QA scan failure with no classified cause",
    id: "nkRTkzumcl",
  },
  failedNoResults: {
    defaultMessage: "No findings from this run are available.",
    description: "QA scan failure result availability",
    id: "/JNYEjMNVT",
  },
  lastCompleted: {
    defaultMessage: "Last completed scan: {date}",
    description: "QA last successful scan timestamp",
    id: "09yHr1a3dj",
  },
  attemptedAt: {
    defaultMessage: "Attempted",
    description: "QA run attempted time label",
    id: "PslOM8EEdU",
  },
  trigger: {
    defaultMessage: "Started by",
    description: "QA run trigger label",
    id: "im+pFp1kIC",
  },
  triggerManual: {
    defaultMessage: "A member",
    description: "QA manual run trigger",
    id: "OhDSK13yKr",
  },
  triggerScheduled: {
    defaultMessage: "Daily schedule",
    description: "QA scheduled run trigger",
    id: "w3VOiHT94r",
  },
  retryScan: {
    defaultMessage: "Retry scan",
    description: "QA retry failed scan button",
    id: "OdGJtDZ6jQ",
  },
  technicalDetails: {
    defaultMessage: "Technical details",
    description: "QA failure diagnostic disclosure",
    id: "bAkdHjBiWF",
  },
  failureCode: {
    defaultMessage: "Failure code",
    description: "QA failure code label",
    id: "59CKJeZUxb",
  },
  runId: {
    defaultMessage: "Run ID",
    description: "QA run ID label",
    id: "obN/tl+Sdr",
  },
  copyRunId: {
    defaultMessage: "Copy run ID",
    description: "QA copy run ID action",
    id: "G73Dfp2P/t",
  },
  scanStopped: {
    defaultMessage: "QA scan stopped",
    description: "QA scan heading when a member stopped the scan",
    id: "4RalXO39D+",
  },
  scanStoppedBadge: {
    defaultMessage: "Stopped",
    description: "QA workspace badge for a scan a member stopped",
    id: "bcwWdmGLE1",
  },
  failureCancelled: {
    defaultMessage: "This scan was stopped before it finished.",
    description: "QA scan reason when a member stopped the scan",
    id: "zAJZaYq6qB",
  },
  runScanAgain: {
    defaultMessage: "Run scan again",
    description: "QA button to start a new scan after one was stopped",
    id: "u56soNDdsX",
  },
  runningStartedAt: {
    defaultMessage: "Started {time}",
    description: "QA running scan start time, as a relative time such as '5 minutes ago'",
    id: "dMCvNb+c9R",
  },
  stalledTitle: {
    defaultMessage: "This scan isn\u2019t making progress",
    description: "QA heading when a running scan has not reported progress for a while",
    id: "6jxWDDLTDN",
  },
  stalledBody: {
    defaultMessage:
      "It hasn\u2019t reported progress since {time}. Stop it and run it again. Scans with no progress for 30 minutes stop on their own.",
    description: "QA explanation for a stalled scan; time is relative, such as '12 minutes ago'",
    id: "FQACnnQ+d3",
  },
  stopScan: {
    defaultMessage: "Stop scan",
    description: "QA button that stops a running scan",
    id: "CFsDuWk+re",
  },
  stopScanTitle: {
    defaultMessage: "Stop this scan?",
    description: "QA stop scan confirmation title",
    id: "yV0xwXDW6y",
  },
  stopScanBody: {
    defaultMessage:
      "Findings from this scan won\u2019t be saved. The last completed scan stays available, and you can run a new scan any time.",
    description: "QA stop scan confirmation body",
    id: "eGcX9Yu5hD",
  },
  keepRunning: {
    defaultMessage: "Keep running",
    description: "QA stop scan confirmation cancel button",
    id: "aBXnMf7EaK",
  },
  stopScanError: {
    defaultMessage: "Couldn't stop the scan. Try again.",
    description: "QA error when stopping a scan fails",
    id: "SJDPLbVLOm",
  },
  running: {
    defaultMessage: "Checking translations\u2026 Results will refresh when the scan finishes.",
    description: "QA review: running",
    id: "vMChOzfTNJ",
  },
  notScanned: {
    defaultMessage: "Not checked yet. Run a scan to review translation quality.",
    description: "QA review: notScanned",
    id: "cgdeN4r2SO",
  },
  runFirstScan: {
    defaultMessage: "Run first scan",
    description: "QA action to start the first scan of a project",
    id: "mBT7UnvJ4o",
  },
  legacy: {
    defaultMessage:
      "This older scan used a limited set of checks. Run a new scan for full coverage.",
    description: "QA review: legacy",
    id: "dhvOiSCT+a",
  },
  skipped: {
    defaultMessage:
      "Some checks were unavailable: {checks}. A clean result does not cover these checks.",
    description: "QA review: skipped",
    id: "PPy4H0Z9Eo",
  },
  summaryErrors: {
    defaultMessage: "{count, plural, one {# error} other {# errors}}",
    description: "QA run summary: error count",
    id: "RTRiDZLUer",
  },
  summaryWarnings: {
    defaultMessage: "{count, plural, one {# warning} other {# warnings}}",
    description: "QA run summary: warning count",
    id: "Hf4qHC8Sxe",
  },
  uncheckedSegments: {
    defaultMessage:
      "Couldn't check {count, plural, one {# string} other {# strings}} in this scan. Their older findings stay open, and the next scan checks them again.",
    description: "QA run notice when some segments could not be checked",
    id: "pkV7QtX3hm",
  },
  carryIncomplete: {
    defaultMessage:
      "Earlier review decisions didn\u2019t carry over to this scan. Findings you ignored or reclassified before may show again; the next scan carries them.",
    description:
      "QA run notice when ignores and reclassifications from earlier scans were not copied",
    id: "dZDkxNottH",
  },
  scoreUnavailable: {
    defaultMessage: "Couldn't calculate the quality score for this scan. Findings are complete.",
    description: "QA run notice when the MQM quality score could not be calculated",
    id: "kUk5BDDWgn",
  },
  qualityEstimateIncomplete: {
    defaultMessage:
      "Quality estimates stopped before every string was scored. Older estimate findings stay open.",
    description: "QA run notice when the per-segment quality estimate did not finish",
    id: "7gD4SKGJ9d",
  },
  grammarIncomplete: {
    defaultMessage:
      "The AI check of grammar and spelling did not reach every string. Its older findings stay open.",
    description:
      "QA run notice when the AI grammar check did not finish, such as when AI credit ran out",
    id: "f6wiOh5o+D",
  },
  guidelineCheckHalted: {
    defaultMessage:
      "Guideline checks stopped before every translation was reviewed. Findings from this scan are incomplete, and older guideline findings stay open.",
    description: "QA run notice when guideline checks halted mid-scan",
    id: "WaSnm7wizj",
  },
  latest: {
    defaultMessage: "View latest scan",
    description: "QA review: latest",
    id: "4yF6F+4xzc",
  },
  scanPicker: {
    defaultMessage: "Scan",
    id: "UYTcVt3FZK",
    description: "Accessible label for the project QA scan picker",
  },
  scanPickerValue: {
    defaultMessage: "Scan: {date}",
    id: "AhhKC7T2t0",
    description: "Project QA scan picker trigger showing the selected scan date",
  },
  scanOption: {
    defaultMessage: "{date} · {summary}",
    id: "XK7JWFwGaI",
    description: "Project QA scan picker option with the scan date and its result",
  },
  scanOptionLatest: {
    defaultMessage: "{date} · {summary} · Latest",
    id: "lxuJnb0riA",
    description: "Project QA scan picker option for the most recent scan",
  },
  scanOptionFailed: {
    defaultMessage: "Failed",
    id: "iRLdkcgIz1",
    description: "Project QA scan picker result for a failed scan",
  },
  scanOptionRunning: {
    defaultMessage: "In progress",
    id: "lDYWBRICCs",
    description: "Project QA scan picker result for a queued or running scan",
  },
});
