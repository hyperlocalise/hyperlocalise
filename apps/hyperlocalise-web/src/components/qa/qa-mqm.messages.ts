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
export const qaMqmDimensionMessages = defineMessages({
  terminology: {
    defaultMessage: "Terminology",
    description: "MQM error dimension: wrong or inconsistent terms",
    id: "o2ws0GAwT2",
  },
  terminologyHelp: {
    defaultMessage: "A term is wrong, or differs from the glossary or the rest of the text.",
    description: "Explains the MQM terminology dimension to a reviewer",
    id: "FgqVQhj9hg",
  },
  accuracy: {
    defaultMessage: "Accuracy",
    description: "MQM error dimension: meaning differs from the source",
    id: "XmSNeryetr",
  },
  accuracyHelp: {
    defaultMessage: "The meaning differs from the source: wrong, added, missing or untranslated.",
    description: "Explains the MQM accuracy dimension to a reviewer",
    id: "9RI9q5nn76",
  },
  linguistic_conventions: {
    defaultMessage: "Language",
    description: "MQM error dimension: linguistic conventions (grammar, spelling, punctuation)",
    id: "ZM4H6e+a9o",
  },
  linguistic_conventionsHelp: {
    defaultMessage: "Grammar, spelling, punctuation or other rules of the target language.",
    description: "Explains the MQM linguistic conventions dimension to a reviewer",
    id: "81D2TnE4L/",
  },
  style: {
    defaultMessage: "Style",
    description: "MQM error dimension: style",
    id: "G8RO8bHtXt",
  },
  styleHelp: {
    defaultMessage: "Correct but awkward, unidiomatic, off-brand or in the wrong register.",
    description: "Explains the MQM style dimension to a reviewer",
    id: "YoTY0fEBfF",
  },
  locale_conventions: {
    defaultMessage: "Locale format",
    description: "MQM error dimension: locale conventions (dates, numbers, currency)",
    id: "sGGMgLnTiW",
  },
  locale_conventionsHelp: {
    defaultMessage:
      "Dates, numbers, currency, units, addresses or phone numbers in the wrong format.",
    description: "Explains the MQM locale conventions dimension to a reviewer",
    id: "bkGejUNCYB",
  },
  audience_appropriateness: {
    defaultMessage: "Audience fit",
    description: "MQM error dimension: audience appropriateness",
    id: "BCAO12CJhw",
  },
  audience_appropriatenessHelp: {
    defaultMessage: "Offensive, culturally inappropriate or unsuitable for the intended readers.",
    description: "Explains the MQM audience appropriateness dimension to a reviewer",
    id: "m1oMYvDH4M",
  },
  design_and_markup: {
    defaultMessage: "Design and markup",
    description: "MQM error dimension: design and markup (tags, layout, truncation)",
    id: "K/Advaqqab",
  },
  design_and_markupHelp: {
    defaultMessage: "Broken tags or placeholders, truncated or overflowing text, broken links.",
    description: "Explains the MQM design and markup dimension to a reviewer",
    id: "kczXGoy98l",
  },
});

export const qaMqmSeverityMessages = defineMessages({
  neutral: {
    defaultMessage: "Neutral",
    description: "MQM severity: noted, costs no points",
    id: "m+pSQ+N2l8",
  },
  neutralHelp: {
    defaultMessage: "Worth noting, such as a preference. Costs no points.",
    description: "Explains the MQM neutral severity",
    id: "rJc193exJh",
  },
  minor: {
    defaultMessage: "Minor",
    description: "MQM severity: minor",
    id: "TaT1roU0Uj",
  },
  minorHelp: {
    defaultMessage: "The meaning is intact; a reader would barely notice.",
    description: "Explains the MQM minor severity",
    id: "A/8lYORA8p",
  },
  major: {
    defaultMessage: "Major",
    description: "MQM severity: major",
    id: "gy3s/kZXTP",
  },
  majorHelp: {
    defaultMessage: "A reader would notice, stumble or misunderstand.",
    description: "Explains the MQM major severity",
    id: "rFDLkcwJfE",
  },
  critical: {
    defaultMessage: "Critical",
    description: "MQM severity: critical",
    id: "3vCrFo/ThN",
  },
  criticalHelp: {
    defaultMessage:
      "Could cause harm or legal exposure, or makes the text unusable. Fails the language.",
    description: "Explains the MQM critical severity",
    id: "m4Lk3mHNVe",
  },
});

export const qaMqmSubcategoryMessages = defineMessages({
  inconsistent_with_termbase: {
    defaultMessage: "Not the glossary term",
    description: "MQM terminology subcategory",
    id: "s4FBQS4uD7",
  },
  inconsistent_use_of_terminology: {
    defaultMessage: "Inconsistent term",
    description: "MQM terminology subcategory",
    id: "5R/PQ3q2ub",
  },
  wrong_term: {
    defaultMessage: "Wrong term",
    description: "MQM terminology subcategory",
    id: "IXP5LyUAlO",
  },
  mistranslation: {
    defaultMessage: "Mistranslation",
    description: "MQM accuracy subcategory",
    id: "IaCrD12fkn",
  },
  overtranslation: {
    defaultMessage: "Overtranslation",
    description: "MQM accuracy subcategory: more specific than the source",
    id: "FAJdwDppke",
  },
  undertranslation: {
    defaultMessage: "Undertranslation",
    description: "MQM accuracy subcategory: less specific than the source",
    id: "b5bAm1Fh7F",
  },
  addition: {
    defaultMessage: "Addition",
    description: "MQM accuracy subcategory: content not in the source",
    id: "EKx90g+fBY",
  },
  omission: {
    defaultMessage: "Omission",
    description: "MQM accuracy subcategory: content missing from the translation",
    id: "5SLf+f9cVW",
  },
  do_not_translate: {
    defaultMessage: "Should not be translated",
    description: "MQM accuracy subcategory: translated content that must stay as is",
    id: "SvG+srkb2A",
  },
  untranslated: {
    defaultMessage: "Untranslated",
    description: "MQM accuracy subcategory",
    id: "+n0DVRtpUr",
  },
  grammar: {
    defaultMessage: "Grammar",
    description: "MQM linguistic subcategory",
    id: "DYkX160PDs",
  },
  punctuation: {
    defaultMessage: "Punctuation",
    description: "MQM linguistic subcategory",
    id: "wy/8YNywNR",
  },
  spelling: {
    defaultMessage: "Spelling",
    description: "MQM linguistic subcategory",
    id: "PyGKcd9LKN",
  },
  unintelligible: {
    defaultMessage: "Unintelligible",
    description: "MQM linguistic subcategory",
    id: "+x1yL5xC9e",
  },
  character_encoding: {
    defaultMessage: "Character encoding",
    description: "MQM linguistic subcategory: garbled characters",
    id: "GdxcIXz+9C",
  },
  textual_conventions: {
    defaultMessage: "Textual conventions",
    description: "MQM linguistic subcategory",
    id: "AtwN62jPZ5",
  },
  organizational_style: {
    defaultMessage: "House style",
    description: "MQM style subcategory: the organization's style guide",
    id: "wVfUZ+dyGx",
  },
  third_party_style: {
    defaultMessage: "Third-party style guide",
    description: "MQM style subcategory",
    id: "lateXebyrq",
  },
  inconsistent_with_external_reference: {
    defaultMessage: "Differs from reference",
    description: "MQM style subcategory: inconsistent with an external reference",
    id: "lAEa1BIzeL",
  },
  language_register: {
    defaultMessage: "Register or tone",
    description: "MQM style subcategory: formal or informal register",
    id: "47ccWh7dtf",
  },
  awkward_style: {
    defaultMessage: "Awkward",
    description: "MQM style subcategory",
    id: "P5VrvvBpe9",
  },
  unidiomatic_style: {
    defaultMessage: "Unidiomatic",
    description: "MQM style subcategory",
    id: "vI3h4gUkOd",
  },
  inconsistent_style: {
    defaultMessage: "Inconsistent style",
    description: "MQM style subcategory",
    id: "Ehgdj3JYW/",
  },
  number_format: {
    defaultMessage: "Number format",
    description: "MQM locale convention subcategory",
    id: "rlt+pIpwZu",
  },
  currency_format: {
    defaultMessage: "Currency format",
    description: "MQM locale convention subcategory",
    id: "gaDNHAqKzz",
  },
  measurement_format: {
    defaultMessage: "Units",
    description: "MQM locale convention subcategory: measurement format",
    id: "iCP0T9Dybs",
  },
  time_format: {
    defaultMessage: "Time format",
    description: "MQM locale convention subcategory",
    id: "XK9KRqSJsS",
  },
  date_format: {
    defaultMessage: "Date format",
    description: "MQM locale convention subcategory",
    id: "FwUaIXyQyn",
  },
  address_format: {
    defaultMessage: "Address format",
    description: "MQM locale convention subcategory",
    id: "g1VP8cRMBD",
  },
  telephone_format: {
    defaultMessage: "Phone number format",
    description: "MQM locale convention subcategory",
    id: "PKeCCC91x+",
  },
  shortcut_key: {
    defaultMessage: "Shortcut key",
    description: "MQM locale convention subcategory",
    id: "VwnfeEpAWI",
  },
  culture_specific_reference: {
    defaultMessage: "Cultural reference",
    description: "MQM audience appropriateness subcategory",
    id: "cRd0QovoqC",
  },
  offensive: {
    defaultMessage: "Offensive",
    description: "MQM audience appropriateness subcategory",
    id: "S9OLmM0VPw",
  },
  end_user_suitability: {
    defaultMessage: "Unsuitable for readers",
    description: "MQM audience appropriateness subcategory: end-user suitability",
    id: "SM724Ff8ZC",
  },
  layout: {
    defaultMessage: "Layout",
    description: "MQM design and markup subcategory",
    id: "uLeLRQq1fo",
  },
  markup_tag: {
    defaultMessage: "Tag or placeholder",
    description: "MQM design and markup subcategory: markup tag",
    id: "MpJwGzfY1m",
  },
  truncation_text_expansion: {
    defaultMessage: "Truncated or too long",
    description: "MQM design and markup subcategory: truncation or text expansion",
    id: "Q5LrjwdY4X",
  },
  missing_text: {
    defaultMessage: "Missing text",
    description: "MQM design and markup subcategory",
    id: "kpJCtkARfY",
  },
  link_cross_reference: {
    defaultMessage: "Broken link",
    description: "MQM design and markup subcategory: link or cross-reference",
    id: "7QoYppZnKq",
  },
});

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
    defaultMessage:
      "Select the wrong words in the translation. Leave nothing selected for an error in the whole segment, such as something missing.",
    description: "QA review: explains how to mark the words of an MQM error",
    id: "iJMev2kQbU",
  },
  markedWords: {
    defaultMessage: "Words with the error",
    description:
      "QA review: label of the field holding the words a reviewer marked as an MQM error",
    id: "BJrKpSU1pq",
  },
  markedText: {
    defaultMessage: "Marked: “{text}”",
    description: "QA review: the words a reviewer selected for an MQM error",
    id: "/nSzSNGr4o",
  },
  wholeSegment: {
    defaultMessage: "No words marked: the error is for the whole segment.",
    description: "QA review: the MQM error applies to the whole segment, with no words marked",
    id: "ay9i4APaar",
  },
  clearSelection: {
    defaultMessage: "Clear",
    description: "QA review: clears the marked words of an MQM error",
    id: "ECceKk3Jns",
  },
  selectionOutside: {
    defaultMessage: "These words are not in the translation.",
    description: "QA review: the words a reviewer typed are not in the translation",
    id: "7FSwru2tpt",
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
  addError: {
    defaultMessage: "Add error",
    description: "QA review: saves a marked MQM error",
    id: "EIp91mZ8Ky",
  },
  saveClassification: {
    defaultMessage: "Save",
    description: "QA review: saves a changed MQM classification",
    id: "yfy4xm8uB6",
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
      "Could not add the error. Run a new scan if the translation changed, then try again.",
    description: "QA review: marking an MQM error failed",
    id: "3Fs5ILIOD+",
  },
  classificationSaved: {
    defaultMessage: "Classification saved. The score is updated.",
    description: "QA review: toast after changing an MQM classification",
    id: "JRlnpTTnjn",
  },
  classifyFailed: {
    defaultMessage: "Could not change the classification. Refresh and try again.",
    description: "QA review: changing an MQM classification failed",
    id: "vdTkQzlMsl",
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
  errorRemoved: {
    defaultMessage: "Error removed. The score is updated.",
    description: "QA review: toast after removing a marked MQM error",
    id: "N2VB+3aJYb",
  },
  undoRemove: {
    defaultMessage: "Undo",
    description: "QA review: toast action that marks a removed MQM error again",
    id: "a/2EcZNbGs",
  },
  removeFailed: {
    defaultMessage: "Could not remove the error. Refresh and try again.",
    description: "QA review: removing a marked MQM error failed",
    id: "h1ggLeJYsH",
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
  byDimensionTitle: {
    defaultMessage: "Penalty points by error type",
    description: "QA overview: chart of MQM penalty points per dimension",
    id: "e4bOYz8XsJ",
  },
  bySeverityTitle: {
    defaultMessage: "Errors by severity",
    description: "QA overview: list of MQM error counts per severity",
    id: "0U4xdwghvc",
  },
  pointsSeries: {
    defaultMessage: "Penalty points",
    description: "QA overview: chart series of MQM penalty points",
    id: "OEh1ZrUt5c",
  },
});
