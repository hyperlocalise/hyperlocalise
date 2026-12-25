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

/**
 * The colors a chart can use. Charts take one of these names, never a color value, so that every
 * series is easy to tell from its neighbors in light and dark and for people with color blindness.
 *
 * - `blue`, `teal`, `purple`, `pink`, `brown`: series, in this order. Any of them can be left out.
 * - `grey`: "Other", what is not recorded, and what something is compared with.
 * - `band-1` to `band-4` and `band-new`: match bands, the closest match strongest.
 *
 * Red, amber and green mean a status, so no series has them.
 */
export type ChartColor =
  | (typeof SERIES)[number]
  | "grey"
  | "band-1"
  | "band-2"
  | "band-3"
  | "band-4"
  | "band-new";

const SERIES = ["blue", "teal", "purple", "pink", "brown"] as const;

/** The most series a chart can name. The rest go in one grey "Other". */
export const MAX_CHART_SERIES = SERIES.length;

/** The color of the series at this place. Past the last color, the series belongs in "Other". */
export function seriesColor(index: number): ChartColor {
  return SERIES[index] ?? "grey";
}

/** The background of a chart's bars and swatches. */
export const CHART_FILLS: Record<ChartColor, string> = {
  blue: "bg-chart-1",
  teal: "bg-chart-2",
  purple: "bg-chart-3",
  pink: "bg-chart-4",
  brown: "bg-chart-5",
  grey: "bg-chart-other",
  "band-1": "bg-chart-band-1",
  "band-2": "bg-chart-band-2",
  "band-3": "bg-chart-band-3",
  "band-4": "bg-chart-band-4",
  "band-new": "bg-chart-band-new",
};
