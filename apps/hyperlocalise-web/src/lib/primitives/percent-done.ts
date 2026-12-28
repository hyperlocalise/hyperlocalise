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
import type { IntlShape } from "react-intl";

/** Work that has started, but is not at 1% yet. */
const UNDER_ONE = "<1";
/** Parts that make a whole can add up to a hair under 100. */
const ROUNDING = 1e-9;

/**
 * How much of a piece of work is done, for a message such as "{percent}% translated". A whole
 * number, rounded down: 99.6% reads as 99, and 100 only when nothing is left. Work that has started
 * never reads as 0.
 */
export function percentDone(percent: number): number | typeof UNDER_ONE {
  if (!(percent > 0)) return 0;
  const whole = Math.min(100, Math.floor(percent + ROUNDING));
  return whole === 0 ? UNDER_ONE : whole;
}

/** `percentDone` with the percent sign of the reader's language. */
export function formatPercentDone(intl: Pick<IntlShape, "formatNumber">, percent: number) {
  const whole = percentDone(percent);
  return whole === UNDER_ONE
    ? `<${intl.formatNumber(0.01, { style: "percent" })}`
    : intl.formatNumber(whole / 100, { style: "percent" });
}

/** The exact percent of `done` in `total`, for `percentDone`. */
export function percentOf(done: number, total: number) {
  if (total <= 0) return 0;
  // Multiplied first: 0.29 * 100 is a little under 29.
  return Math.min(100, Math.max(0, (done * 100) / total));
}
