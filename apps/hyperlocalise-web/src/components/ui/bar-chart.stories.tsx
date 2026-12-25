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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { BarChart, type BarChartRow } from "./bar-chart";
import { Language } from "./language";
import { seriesColor } from "./chart-color";

const WRITERS = [
  { key: "memory", label: "Translation memory", color: "teal" },
  { key: "ai", label: "AI", color: "purple" },
  { key: "person", label: "Person", color: "blue" },
] as const;

/** Days up to December 14, each with a value for the three writers. */
function days(count: number): BarChartRow[] {
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(Date.UTC(2026, 11, 15 - count + index));
    const weekend = date.getUTCDay() % 6 === 0;
    const wave = 1 + Math.sin(index * 1.7) / 3;
    return {
      label: date.toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" }),
      values: weekend ? [0, 240, 0] : [620, 1900, 1150].map((words) => Math.round(words * wave)),
    };
  });
}

const usd = (value: number) => value.toLocaleString("en", { style: "currency", currency: "USD" });

const meta = {
  title: "UI/BarChart",
  component: BarChart,
  tags: ["autodocs"],
  args: {
    label: "Words finished, December 1 to 14, by where the text came from",
    series: WRITERS,
    rows: days(14),
    fractions: false,
  },
  argTypes: { series: { control: false }, rows: { control: false } },
} satisfies Meta<typeof BarChart>;

export default meta;
type Story = StoryObj<typeof BarChart>;

/**
 * A scale, a legend with each part's total and share, and a readout for the bar under the pointer.
 * The arrow keys move through the bars too.
 */
export const Default: Story = {};

/** One series needs no legend: the title above the chart names it. */
export const OneSeries: Story = {
  args: {
    label: "Words finished, December 1 to 14",
    series: [{ key: "words", label: "Words", color: "blue" }],
    rows: days(14).map((row) => ({ ...row, values: [row.values[0]! + row.values[1]!] })),
  },
};

/** A bar that isn't complete is striped, and `partial` says why. */
export const NotCompleteYet: Story = {
  args: {
    label: "Words finished, by week",
    rows: [
      {
        label: "Nov 23",
        title: "Week of Nov 23",
        values: [900, 2100, 1400],
        partial: "Only Nov 27 – 29",
      },
      { label: "Nov 30", title: "Week of Nov 30", values: [2300, 5200, 3100] },
      { label: "Dec 7", title: "Week of Dec 7", values: [2600, 4700, 3500] },
      { label: "Dec 14", title: "Week of Dec 14", values: [2100, 6100, 2900] },
      { label: "Dec 21", title: "Week of Dec 21", values: [700, 1900, 800], partial: "So far" },
    ],
  },
};

/** Labels make room for each other, and the last one always shows. */
export const NinetyDays: Story = {
  args: { label: "Words finished, last 90 days", rows: days(90) },
};

/** `display` stands in for a series' name on screen, here a language with its flag. */
export const Languages: Story = {
  args: {
    label: "Words by language, December 1 to 14",
    series: (["de-DE", "ja-JP", "pt-BR", "fr-FR", "ar-SA"] as const).map((locale, index) => ({
      key: locale,
      label: locale,
      display: <Language locale={locale} show="name" />,
      color: seriesColor(index),
    })),
    rows: days(14).map((row, index) => ({
      ...row,
      values: [...row.values, 300 + index * 20, 180 + (index % 4) * 60],
    })),
  },
};

/** For money, `fractions` allows lines between whole numbers, and the formatters write it. */
export const Money: Story = {
  args: {
    label: "AI credit used, December 1 to 7",
    series: [
      { key: "translation", label: "Translation", color: "blue" },
      { key: "other", label: "Other", color: "grey" },
    ],
    rows: [0.42, 0.61, 0.18, 0, 0.93, 0.77, 0.35].map((spent, index) => ({
      label: `Dec ${index + 1}`,
      values: [spent, spent / 4],
    })),
    fractions: true,
    formatValue: usd,
    formatShort: usd,
  },
};
