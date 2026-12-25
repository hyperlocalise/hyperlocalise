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

/** Names and one-line explanations of the MQM dimensions, in reviewers' words. */
export const qaMqmMessages = defineMessages({
  markError: {
    defaultMessage: "Mark an error",
    description: "QA review: opens the form to mark an MQM error in a translation",
    id: "H1IaDl9v2X",
  },
  markErrorNeedsScoring: {
    defaultMessage: "Turn on Score scans in QA settings, then rescan, to mark errors here.",
    description:
      "QA review: shown on a finding row when reviewers cannot mark errors because the scan was not scored",
    id: "zv0NBcuWfp",
  },
  markErrorTitle: {
    defaultMessage: "Mark an error in this translation",
    description: "QA review: heading of the form to mark an MQM error",
    id: "iZzkh2gb5I",
  },
  selectHint: {
    defaultMessage: "Select words in the translation to narrow it.",
    description: "QA review: explains how to mark the words of an MQM error",
    id: "FpU7wUMB04",
  },
  markedText: {
    defaultMessage: "“{text}”",
    description: "QA review: the words a reviewer selected for an MQM error",
    id: "clUYUlt+oa",
  },
  wholeSegment: {
    defaultMessage: "Whole segment",
    description: "QA review: the MQM error applies to the whole segment, with no words marked",
    id: "eD6O6zo790",
  },
  clearSelection: {
    defaultMessage: "Clear",
    description: "QA review: clears the marked words of an MQM error",
    id: "ECceKk3Jns",
  },
  dimension: {
    defaultMessage: "Error type",
    description: "QA review: label of the MQM dimension field",
    id: "qwQDh1HfRB",
  },
  subcategory: {
    defaultMessage: "Detail",
    description: "QA review: label of the optional MQM subcategory field",
    id: "uEFPT8OG5S",
  },
  anySubcategory: {
    defaultMessage: "Not specified",
    description: "QA review: no MQM subcategory chosen",
    id: "ElbR/TW7WO",
  },
  severity: {
    defaultMessage: "Severity",
    description: "QA review: label of the MQM severity field",
    id: "sA3xyMzMyu",
  },
  severityPoints: {
    defaultMessage: "{points, plural, =0 {No points} one {# point} other {# points}}",
    description: "QA review: penalty points an MQM severity costs",
    id: "SZSgVWcT8w",
  },
  comment: {
    defaultMessage: "Comment",
    description: "QA review: label of the optional comment on a marked MQM error",
    id: "+ar4usMDEu",
  },
  commentPlaceholder: {
    defaultMessage: "Optional: what is wrong, or a better wording",
    description: "QA review: placeholder of the comment on a marked MQM error",
    id: "Bw7aqMqP17",
  },
  marking: {
    defaultMessage: "Marking",
    description: "QA review: label before the words a reviewer marked, or Whole segment",
    id: "ePm2WZMhzV",
  },
  addErrorWithPoints: {
    defaultMessage: "Add error · {points, plural, =0 {no points} one {−# point} other {−# points}}",
    description: "QA review: submit button that adds an MQM error, with the points it costs",
    id: "b+TlDGy121",
  },
  saveWithPoints: {
    defaultMessage: "Save · {points, plural, =0 {no points} one {−# point} other {−# points}}",
    description: "QA review: submit button that saves a finding's new severity, with its points",
    id: "tt4UzZXUR3",
  },
  cancel: {
    defaultMessage: "Cancel",
    description: "QA review: closes the MQM error form",
    id: "Ghr98UHA4Q",
  },
  errorAdded: {
    defaultMessage: "Error added. The score is updated.",
    description: "QA review: toast after marking an MQM error",
    id: "UwXYwFlzcx",
  },
  annotateFailed: {
    defaultMessage:
      "Couldn't add the error. Run a new scan if the translation changed, then try again.",
    description: "QA review: marking an MQM error failed",
    id: "lckFNeTg6W",
  },
  classifyFailed: {
    defaultMessage: "Couldn't change the classification. Refresh and try again.",
    description: "QA review: changing an MQM classification failed",
    id: "0MzQNIB2Yu",
  },
  reclassify: {
    defaultMessage: "Change type or severity",
    description: "QA review: opens the form to change a finding's MQM dimension and severity",
    id: "wwzgJ3GYAa",
  },
  resetClassification: {
    defaultMessage: "Back to check default",
    description: "QA review: puts an automatic finding back on its default MQM classification",
    id: "6w9sbsGLZH",
  },
  removeError: {
    defaultMessage: "Remove error",
    description: "QA review: removes an MQM error a reviewer marked",
    id: "xFvWFYfmZH",
  },
  removeFailed: {
    defaultMessage: "Couldn't remove the error. Refresh and try again.",
    description: "QA review: removing a marked MQM error failed",
    id: "EtckD7Ws2X",
  },
  moreActions: {
    defaultMessage: "More actions for this finding",
    description: "QA review: accessible label of a finding's actions menu",
    id: "KZDkAG0zXs",
  },
  originAi: {
    defaultMessage: "AI review",
    description: "QA review: the MQM error was marked by the AI reviewer",
    id: "dTWROsEvrp",
  },
  originReviewer: {
    defaultMessage: "Reviewer",
    description: "QA review: the MQM error was marked by a person",
    id: "rCYEq9zWxO",
  },
  reclassified: {
    defaultMessage: "Changed by a reviewer",
    description: "QA review: a reviewer changed the finding's MQM classification",
    id: "doyUjp+9tX",
  },
  noComment: {
    defaultMessage: "{dimension} error",
    description: "QA review: fallback text of a reviewer's MQM error with no comment",
    id: "WzSXpJI0Jl",
  },
  scoreImpact: {
    defaultMessage: "{severity} · {points, plural, =0 {no points} one {# point} other {# points}}",
    description: "QA review: a finding's MQM severity and the points it costs",
    id: "EnOjgospJ2",
  },
  chargeRepeat: {
    defaultMessage: "Repeat · charged once",
    description:
      "QA review: badge on a finding that repeats the same error elsewhere, so the score charges it only once",
    id: "0bI3GXCkXP",
  },
  chargeDuplicate: {
    defaultMessage: "Duplicate · charged once",
    description:
      "QA review: badge on a finding that describes the same problem as another finding on the segment, so the score charges only the more severe one",
    id: "WuvfsCrtqG",
  },
  chargeUnscored: {
    defaultMessage: "Not scored",
    description:
      "QA review: badge on a finding the quality score leaves out: a missing translation, or a low AI estimate waiting for review",
    id: "ll+BQlJjT+",
  },
  bySeverityTitle: {
    defaultMessage: "Errors by severity",
    description: "QA overview: list of MQM error counts per severity",
    id: "0U4xdwghvc",
  },
});
