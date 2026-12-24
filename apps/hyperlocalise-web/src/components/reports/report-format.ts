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
"use client";

import type { IntlShape } from "react-intl";

import type { ReportChange } from "@/lib/reporting/report-period";
import type {
  BandTier,
  RateBasis,
  ReportStep,
  ReportUnit,
  TaskStep,
} from "@/lib/reporting/report-units";
import type { MatchBucket } from "@/lib/reporting/word-analysis";

import { costEstimateTabMessages } from "./cost-estimate-tab.messages";
import { reportsPageMessages as messages } from "./reports-page.messages";

/** Formatting shared by the Reports page's sections. */

export function formatCount(intl: IntlShape, value: number) {
  return intl.formatNumber(Math.round(value));
}

/** Token counts, shortened: 43.7M. */
export function formatCompact(intl: IntlShape, value: number) {
  return intl.formatNumber(value, { notation: "compact", maximumFractionDigits: 1 });
}

/** A fixed-point USD amount from the API, such as "1234.50000000". */
export function formatUsd(intl: IntlShape, value: string | null) {
  if (value === null) return "—";
  return intl.formatNumber(Number(value), { style: "currency", currency: "USD" });
}

/** A rate with every decimal it was set with, since per-character rates are often tiny. */
export function formatRateAmount(intl: IntlShape, value: string) {
  return intl.formatNumber(Number(value), {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 8,
  });
}

const PER_BASIS = {
  word: costEstimateTabMessages.perBasis_word,
  character: costEstimateTabMessages.perBasis_character,
  character_with_spaces: costEstimateTabMessages.perBasis_character_with_spaces,
  hour: costEstimateTabMessages.perBasis_hour,
} as const satisfies Record<RateBasis, unknown>;

/** A rate with the unit it is charged per: "$0.04 / character". */
export function ratePerBasis(intl: IntlShape, rate: string, basis: RateBasis) {
  return intl.formatMessage(PER_BASIS[basis], { rate: formatRateAmount(intl, rate) });
}

/** A share as a whole percentage, never rounded up to 100% or down to 0% when it is neither. */
export function formatShare(intl: IntlShape, share: number | null) {
  if (share === null) return "—";
  if (share > 0 && share < 0.005) return intl.formatMessage(messages.belowOnePercent);
  if (share >= 0.995 && share < 1) return intl.formatMessage(messages.aboveNinetyNinePercent);
  return intl.formatNumber(share, { style: "percent", maximumFractionDigits: 0 });
}

export function formatDuration(intl: IntlShape, minutes: number) {
  const whole = Math.round(minutes);
  return intl.formatMessage(messages.duration, {
    hours: intl.formatNumber(Math.floor(whole / 60)),
    minutes: String(whole % 60).padStart(2, "0"),
  });
}

/**
 * How a headline number changed against the previous period, in a neutral sentence. When the
 * previous value was 0 the change is the plain difference, written with `formatValue` so it is
 * in the card's own unit (hours, dollars); a count by default. Nothing, when Reports was not yet
 * recording the whole previous period: the card then shows no comparison at all, as Stripe's
 * dashboards do, rather than a line about missing data.
 */
export function formatChange(
  intl: IntlShape,
  change: ReportChange,
  days: number,
  formatValue: (value: number) => string = (value) => intl.formatNumber(Math.round(value)),
) {
  const previous = intl.formatMessage(messages.previousPeriod, { days });
  switch (change.kind) {
    case "no_earlier_data":
      return undefined;
    case "unavailable":
      return intl.formatMessage(messages.changeUnavailable);
    case "points":
      return intl.formatMessage(messages.changePoints, {
        change: intl.formatNumber(change.value, { signDisplay: "exceptZero" }),
        count: Math.abs(change.value),
        previous,
      });
    case "percent":
      return intl.formatMessage(messages.changeAgainstPrevious, {
        change: intl.formatNumber(change.value / 100, {
          style: "percent",
          signDisplay: "exceptZero",
        }),
        previous,
      });
    case "difference":
      return intl.formatMessage(messages.changeAgainstPrevious, {
        change: `${change.value > 0 ? "+" : change.value < 0 ? "-" : ""}${formatValue(Math.abs(change.value))}`,
        previous,
      });
  }
}

export type ReportTrend = "up" | "down" | "flat";

/** Which way a change went, or nothing when there is no change to show. */
export function changeTrend(change: ReportChange): ReportTrend | undefined {
  if (change.kind === "no_earlier_data" || change.kind === "unavailable") return undefined;
  return change.value > 0 ? "up" : change.value < 0 ? "down" : "flat";
}

/** A figure's change against the previous period: its text and which way it went. */
export function statCardChange(
  intl: IntlShape,
  change: ReportChange,
  days: number,
  formatValue?: (value: number) => string,
) {
  return { change: formatChange(intl, change, days, formatValue), trend: changeTrend(change) };
}

const UNIT_MESSAGES = {
  words: messages.unitWords,
  strings: messages.unitStrings,
  characters: messages.unitCharacters,
  characters_with_spaces: messages.unitCharactersWithSpaces,
} as const satisfies Record<ReportUnit, unknown>;

export function unitLabel(intl: IntlShape, unit: ReportUnit) {
  return intl.formatMessage(UNIT_MESSAGES[unit]);
}

const BAND_MESSAGES = {
  repetition: messages.band_repetition,
  "101": messages.band_101,
  "100": messages.band_100,
  "95-99": messages["band_95-99"],
  "85-94": messages["band_85-94"],
  "75-84": messages["band_75-84"],
  "50-74": messages["band_50-74"],
  new: messages.band_new,
  unavailable: messages.band_unavailable,
} as const satisfies Record<MatchBucket, unknown>;

/** Band tiers in one hue, the strongest match most prominent; new work, with no match, in grey. */
export const TIER_COLORS: Record<BandTier, string> = {
  exact: "var(--chart-band-1)",
  high: "var(--chart-band-2)",
  fuzzy: "var(--chart-band-3)",
  low: "var(--chart-band-4)",
  new: "var(--chart-band-new)",
};

export function bandLabel(intl: IntlShape, bucket: MatchBucket) {
  return intl.formatMessage(BAND_MESSAGES[bucket]);
}

export function stepLabel(intl: IntlShape, step: ReportStep) {
  return intl.formatMessage(
    step === "translation" ? messages.stepTranslation : messages.stepReview,
  );
}

const TASK_STEP_MESSAGES = {
  translate: messages.taskStepTranslate,
  post_edit: messages.taskStepPostEdit,
  proofread: messages.taskStepProofread,
  other: messages.taskStepOther,
} as const satisfies Record<TaskStep, unknown>;

export function taskStepLabel(intl: IntlShape, step: TaskStep) {
  return intl.formatMessage(TASK_STEP_MESSAGES[step]);
}

/**
 * Sentences one after another: with a space between them, but none after a full-width stop, as
 * Japanese and Chinese end theirs. Decided at each join, since a sentence not yet translated
 * shows in English.
 */
export function joinSentences(parts: (string | null)[]) {
  return parts
    .filter((part): part is string => Boolean(part))
    .reduce(
      (text, part) => (text ? `${text}${/[。！？]$/.test(text) ? "" : " "}${part}` : part),
      "",
    );
}
