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
    // oxlint-disable-next-line hyperlocalise/one-name -- MQM's own name for it.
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
