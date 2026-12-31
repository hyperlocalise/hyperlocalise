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
/** In whole US dollars. */
export type AutoTopupSettings = {
  enabled: boolean;
  /** Credit is bought when less than this is left. */
  thresholdUsd: number;
  amountUsd: number;
  /** Null when there is no limit. */
  monthlyLimitUsd: number | null;
};

export type AutoTopup = {
  hasPaymentMethod: boolean;
  /** Payments failed several times in a row, so no more are tried. */
  paused: boolean;
  /** Null until someone sets it up. */
  settings: AutoTopupSettings | null;
  /** Known only while there is a monthly limit. */
  chargedThisMonthUsd: number | null;
};

/** What people typed. */
export type AutoTopupDraft = {
  enabled: boolean;
  threshold: string;
  amount: string;
  monthlyLimit: string;
};

/** The same limits as go-svc (`billing-auto-topup.go`). */
export const AUTO_TOPUP_LIMITS = {
  threshold: { min: 1, max: 1_000 },
  amount: { min: 10, max: 1_000 },
  monthlyLimit: { max: 100_000 },
} as const;

const FIRST_DRAFT: AutoTopupDraft = {
  enabled: false,
  threshold: "5",
  amount: "20",
  monthlyLimit: "",
};

export function draftOf(settings: AutoTopupSettings | null): AutoTopupDraft {
  if (!settings) return FIRST_DRAFT;
  return {
    enabled: settings.enabled,
    threshold: String(settings.thresholdUsd),
    amount: String(settings.amountUsd),
    monthlyLimit: settings.monthlyLimitUsd === null ? "" : String(settings.monthlyLimitUsd),
  };
}

const dollars = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text.trim()) : Number.NaN);
const isWithin = (value: number, { min, max }: { min: number; max: number }) =>
  value >= min && value <= max;

/** Which fields can't be saved as they are. */
export function autoTopupMistakes({ threshold, amount, monthlyLimit }: AutoTopupDraft) {
  const isAmountWrong = !isWithin(dollars(amount), AUTO_TOPUP_LIMITS.amount);
  return {
    threshold: !isWithin(dollars(threshold), AUTO_TOPUP_LIMITS.threshold),
    amount: isAmountWrong,
    monthlyLimit:
      monthlyLimit.trim() !== "" &&
      !isWithin(dollars(monthlyLimit), {
        min: isAmountWrong ? AUTO_TOPUP_LIMITS.amount.min : dollars(amount),
        max: AUTO_TOPUP_LIMITS.monthlyLimit.max,
      }),
  };
}

/** For a draft without mistakes. */
export function settingsOf(draft: AutoTopupDraft): AutoTopupSettings {
  return {
    enabled: draft.enabled,
    thresholdUsd: dollars(draft.threshold),
    amountUsd: dollars(draft.amount),
    monthlyLimitUsd: draft.monthlyLimit.trim() === "" ? null : dollars(draft.monthlyLimit),
  };
}
