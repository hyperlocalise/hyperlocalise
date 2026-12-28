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
/** One day of a figure, such as `{ date: "2026-09-04", value: 1200 }`. */
export type DomainMetricPoint = { date: string; value: number };

/** How a figure changed from the first day to the last, or null with fewer than two days. */
export function summarizeMetricHistory(history: readonly DomainMetricPoint[] | undefined) {
  if (!history || history.length < 2) return null;
  const first = history[0]!.value;
  const last = history[history.length - 1]!.value;
  const change = last - first;
  return {
    direction: change > 0 ? ("up" as const) : change < 0 ? ("down" as const) : ("same" as const),
    change,
    percentage: first === 0 ? null : change / first,
  };
}
