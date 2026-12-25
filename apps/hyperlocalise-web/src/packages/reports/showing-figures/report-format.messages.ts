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

export const reportFormatMessages = defineMessages({
  stepTranslation: {
    id: "fZ3nfBt9mP",
    defaultMessage: "Translation",
    description: "The translation step of a task",
  },
  stepReview: {
    id: "RyeyBYrwhA",
    defaultMessage: "Review",
    description: "The review step of a task",
  },
  taskStepTranslate: {
    id: "1sNrHSCdFv",
    defaultMessage: "Translate",
    description: "What a task is for: translating from scratch",
  },
  taskStepPostEdit: {
    id: "xEggMJ8I+h",
    defaultMessage: "Post-edit",
    description: "What a task is for: editing machine translation",
  },
  taskStepProofread: {
    id: "cCr/fhUFwD",
    defaultMessage: "Proofread",
    description: "What a task is for: proofreading translations",
  },
  taskStepOther: {
    id: "4Y+Gg4iSBv",
    defaultMessage: "Other",
    description:
      "What a task is for when it is not translating, post-editing or proofreading, such as research or syncing",
  },
  unitWords: {
    id: "1lT931wc3f",
    defaultMessage: "Words",
    description: "Unit switch option: count words",
  },
  unitStrings: {
    id: "6dh6dF3EHq",
    defaultMessage: "Strings",
    description: "Unit switch option: count strings",
  },
  unitCharacters: {
    id: "6r8cuX3FOc",
    defaultMessage: "Characters",
    description: "Unit switch option: count characters without spaces",
  },
  unitCharactersWithSpaces: {
    id: "ctUsBvUQhx",
    defaultMessage: "Characters with spaces",
    description: "Unit switch option: count characters including spaces",
  },
  unitLabel: {
    id: "ccTvsJEnIB",
    defaultMessage: "Unit",
    description: "Accessible name of the unit switch",
  },
  band_repetition: {
    id: "LStr0RUzNf",
    defaultMessage: "Repetition",
    description: "Match band: strings repeated within the work",
  },
  band_101: {
    id: "QSHn1Glmxj",
    defaultMessage: "101% (in context)",
    description:
      "Match band: exact translation memory matches translated under the same string key and context",
  },
  band_100: {
    id: "CRO3i+O935",
    defaultMessage: "100%",
    description: "Match band: exact translation memory matches",
  },
  "band_95-99": {
    id: "Qn3K4+z1cy",
    defaultMessage: "95–99%",
    description: "Match band: near-exact translation memory matches",
  },
  "band_85-94": {
    id: "21BTHuKjSm",
    defaultMessage: "85–94%",
    description: "Match band: high fuzzy translation memory matches",
  },
  "band_75-84": {
    id: "fr8STrS4dG",
    defaultMessage: "75–84%",
    description: "Match band: fuzzy translation memory matches",
  },
  "band_50-74": {
    id: "ZmAOYHuvP1",
    defaultMessage: "50–74%",
    description: "Match band: low fuzzy translation memory matches",
  },
  band_new: {
    id: "0qhb2tQ4rM",
    defaultMessage: "New",
    description: "Match band: no useful translation memory match",
  },
  band_unavailable: {
    id: "Xu+vOrX3nX",
    defaultMessage: "Not matched",
    description: "Match band: strings that could not be compared with the translation memory",
  },
  previousPeriod: {
    id: "pQRCBKEJtT",
    defaultMessage: "previous {days, plural, one {day} other {# days}}",
    description: "The period a change is compared with: the same number of days just before",
  },
  belowOnePercent: {
    id: "h+xR1ab29F",
    defaultMessage: "under 1%",
    description: "A share above zero but under one percent",
  },
  aboveNinetyNinePercent: {
    id: "VgqRrRxHZ3",
    defaultMessage: "over 99%",
    description: "A share above 99 percent but not complete",
  },
  changeAgainstPrevious: {
    id: "vLHxLYllnD",
    defaultMessage: "{change} vs {previous}",
    description:
      "Change of a number against the previous period: the signed change, then the period it is compared with, such as +12% vs previous 28 days",
  },
  changePoints: {
    id: "CLpCQ8Q6NT",
    defaultMessage: "{change} {count, plural, one {point} other {points}} vs {previous}",
    description:
      "Change of a share in percentage points; change is the signed number, count its size, previous the period compared with",
  },
  changeUnavailable: {
    id: "zyXPWyhbra",
    defaultMessage: "No change to show",
    description: "Shown when there is nothing to compare a share with",
  },
  duration: {
    id: "z2YAHDPnDu",
    defaultMessage: "{hours} h {minutes} m",
    description: "A length of time in hours and minutes",
  },
  perBasis_word: {
    id: "dkIu1uII2Q",
    defaultMessage: "{rate} / word",
    description: "A rate charged per word",
  },
  perBasis_character: {
    id: "12tUFj7BbU",
    defaultMessage: "{rate} / character",
    description: "A rate charged per character without spaces",
  },
  perBasis_character_with_spaces: {
    id: "bqwyHljaun",
    defaultMessage: "{rate} / character with spaces",
    description: "A rate charged per character including spaces",
  },
  perBasis_hour: {
    id: "soYVsa2P7b",
    defaultMessage: "{rate} / hour",
    description: "A rate charged per hour",
  },
});
