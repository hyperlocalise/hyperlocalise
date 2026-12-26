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

export const qaOverviewMessages = defineMessages({
  changeSincePrevious: {
    defaultMessage: "{change} vs previous scan",
    id: "20xz2v3+tc",
    description:
      "QA metric card change compared with the previous completed scan, for example +3 vs previous scan",
  },
  noChange: {
    defaultMessage: "Same as previous scan",
    id: "RsVaeettZj",
    description:
      "QA metric card note when the count did not change since the previous completed scan",
  },
  overviewLabel: {
    defaultMessage: "QA overview",
    id: "JoynZtXibd",
    description: "QA overview section label",
  },
  errorsMetric: {
    defaultMessage: "Errors",
    id: "RduxbsDn4x",
    description: "QA overview metric label for errors",
  },
  warningsMetric: {
    defaultMessage: "Warnings",
    id: "+tIoU7x2PF",
    description: "QA overview metric label for warnings",
  },
  segmentsMetric: {
    defaultMessage: "Translations checked",
    id: "gTlvQnnMVi",
    description: "QA overview metric label for translations checked",
  },
  scansDaily: {
    defaultMessage: "Scans daily",
    id: "Nvgh1C7lWr",
    description: "Project QA overview detail when the daily schedule is on",
  },
  scansManual: {
    defaultMessage: "Manual scans only",
    id: "3ZTAwhOgvz",
    description: "Project QA overview detail when the daily schedule is off",
  },
  selectedScanDetail: {
    defaultMessage: "From the selected scan",
    id: "ZhKvDu+LHx",
    description: "Project QA overview metric detail for counts from the selected scan",
  },
  languagesWithFindings: {
    defaultMessage:
      "{count, plural, one {# language has findings} other {# languages have findings}}",
    id: "hI5mcHlF5p",
    description: "Project QA overview metric detail for languages with findings",
  },
  estimateMetric: {
    defaultMessage: "Estimated quality",
    id: "1cO9bQ1Q+8",
    description: "QA overview: metric card label for the average AI quality estimate of the scan",
  },
  estimateSource: {
    defaultMessage: "Estimated by AI · {detail}",
    id: "UEf/vDfHy9",
    description:
      "QA overview: under the estimated quality metric. {detail} is how many segments scored low, such as 12 segments below 70",
  },
  estimateDetail: {
    defaultMessage:
      "{count, plural, =0 {No segments below {threshold}} one {# segment below {threshold}} other {# segments below {threshold}}}",
    id: "TAFjOxPMm4",
    description:
      "QA overview: detail under the estimated quality metric; count is segments scored below the threshold",
  },
  qualityMetric: {
    defaultMessage: "Quality score",
    id: "34a9MdnGLI",
    description: "Project QA overview: metric card label for the scan's MQM score",
  },
  qualityPassedDetail: {
    defaultMessage: "Passed · threshold {threshold}",
    id: "bukf9DJ0yp",
    description: "Project QA overview: every language reached the pass threshold",
  },
  completionDetail: {
    defaultMessage: "{percent} translated",
    id: "kiVfFUNQ++",
    description:
      "Project QA overview: share of source words that have a translation; the quality score covers only these",
  },
  reviewedScore: {
    defaultMessage:
      "Reviewed score {score} from {count, plural, one {# reviewed finding} other {# reviewed findings}}",
    id: "lWD2na2Vc9",
    description:
      "Project QA overview: the quality score counting only findings a person added, reclassified or reviewed",
  },
  reviewedScoreNone: {
    defaultMessage: "No reviewed findings yet",
    id: "ArQdm3I5Bq",
    description: "Project QA overview: no person has reviewed or added a finding in this scan",
  },
  qualityFailedDetail: {
    defaultMessage:
      "{count, plural, one {# language} other {# languages}} below threshold {threshold}",
    id: "qodhPbECWl",
    description: "Project QA overview: languages that did not pass the quality threshold",
  },
  projectsMetric: {
    defaultMessage: "Projects scanned",
    id: "1ypof61znu",
    description: "Workspace QA metric label for projects whose latest scan completed",
  },
  projectsScannedValue: {
    defaultMessage: "{scanned} of {total}",
    id: "0eBwazbNJY",
    description: "Workspace QA count of scanned projects out of all native projects",
  },
  acrossProjects: {
    defaultMessage: "Across {count, plural, one {# scanned project} other {# scanned projects}}",
    id: "CGTBa8RUXl",
    description: "Workspace QA metric detail naming how many projects the totals cover",
  },
  latestScansDetail: {
    defaultMessage: "From each project’s latest completed scan",
    id: "9y+XnFTl5s",
    description: "Workspace QA metric detail explaining where translation counts come from",
  },
  statusScanned: {
    defaultMessage: "Up to date",
    id: "gj0d/a8fYA",
    description: "Workspace QA project status when its latest scan completed",
  },
  statusRunning: {
    defaultMessage: "Scanning",
    id: "K4CwoA7ICc",
    description: "Workspace QA project status while a scan is queued or running",
  },
  statusNotScanned: {
    defaultMessage: "Not scanned",
    id: "VN8yjG8Ix9",
    description: "Workspace QA project status when it has never been scanned",
  },
  scanFailed: {
    defaultMessage: "Failed",
    id: "HVJc35pF4L",
    description: "Workspace QA: projects whose latest scan failed, in the scanned projects graph",
  },
});
