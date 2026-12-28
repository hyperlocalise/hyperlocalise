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

export type ChartScale = {
  /** The value at the top line. */
  max: number;
  /** The value of each line, from 0 up. */
  ticks: number[];
};

const STEPS = [0.2, 0.5, 1, 2];
const MOST_STEPS = 6;

/**
 * A scale from 0 with at most seven lines, on round values. `whole` keeps the lines on whole
 * numbers, for things that are counted.
 */
export function chartScale(highest: number, whole = true): ChartScale {
  if (!(highest > 0)) return { max: 1, ticks: [0, 1] };
  const magnitude = 10 ** Math.floor(Math.log10(highest));
  const round = STEPS.find((step) => highest / (step * magnitude) <= MOST_STEPS) ?? 2;
  const step = whole ? Math.max(1, round * magnitude) : round * magnitude;
  // A hair under a line still ends on that line, whatever floating point makes of the division.
  const count = Math.max(1, Math.ceil(highest / step - 1e-9));
  const ticks = Array.from({ length: count + 1 }, (_, index) =>
    Number((index * step).toPrecision(12)),
  );
  return { max: ticks[count]!, ticks };
}

/**
 * Each value's share of their sum in whole percents that add up to 100. What rounding leaves goes
 * to the values that lost most by it.
 */
export function wholeShares(values: readonly number[]): number[] {
  const total = values.reduce((sum, value) => sum + value, 0);
  if (!(total > 0)) return values.map(() => 0);
  const exact = values.map((value) => (value / total) * 100);
  const shares = exact.map(Math.floor);
  const left = 100 - shares.reduce((sum, share) => sum + share, 0);
  exact
    .map((share, index) => ({ index, lost: share - Math.floor(share) }))
    .toSorted((a, b) => b.lost - a.lost)
    .slice(0, left)
    .forEach(({ index }) => shares[index]!++);
  return shares;
}

const WIDE = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef]/u;

/** About how wide a 12px label is. Chinese, Japanese and Korean letters are twice as wide. */
function labelWidth(label: string) {
  return Array.from(label).reduce((width, letter) => width + (WIDE.test(letter) ? 12 : 6.5), 0);
}

/** Room between two labels. */
const LABEL_GAP = 16;

/**
 * Which labels fit under a plot of this width: every second, third and so on, and always the last
 * one, because the newest is what people look for.
 */
export function visibleLabels(labels: readonly string[], width: number): Set<number> {
  const last = labels.length - 1;
  const widest = Math.max(0, ...labels.map(labelWidth));
  const slot = Math.max(width / Math.max(1, labels.length), 0.1);
  const every = Math.max(1, Math.ceil((widest + LABEL_GAP) / slot));
  const shown = labels.map((_, index) => index).filter((index) => (last - index) % every === 0);
  // The last label ends at the plot's edge instead of sitting under its narrow bar, so the one
  // before it may have to go.
  if (every > 1 && (every + 0.5) * slot < widest * 1.5 + LABEL_GAP) shown.splice(-2, 1);
  return new Set(shown);
}
