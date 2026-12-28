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

import { Language } from "./language";
import { RankedBars } from "./ranked-bars";

const meta = {
  title: "UI/RankedBars",
  component: RankedBars,
  tags: ["autodocs"],
  args: {
    label: "Finished words by language",
    rows: [
      { key: "de-DE", value: 12480, share: "46%" },
      { key: "ja-JP", value: 8210, share: "30%" },
      { key: "pt-BR", value: 5930, share: "22%" },
      { key: "zh-Hant-TW", value: 540, share: "2%" },
    ].map(({ key, value, share }) => ({
      key,
      label: <Language locale={key} show="name" />,
      value,
      valueLabel: value.toLocaleString("en"),
      detail: share,
    })),
  },
  argTypes: { rows: { control: false } },
} satisfies Meta<typeof RankedBars>;

export default meta;
type Story = StoryObj<typeof RankedBars>;

/** Every bar starts from the same line, so they are easy to compare. */
export const Default: Story = {};

/** A color only when it means something, such as match bands. */
export const MatchBands: Story = {
  args: {
    label: "Match bands",
    rows: [
      { key: "100", label: "100%", value: 4000, valueLabel: "4,000", color: "band-1" },
      { key: "95", label: "95–99%", value: 2600, valueLabel: "2,600", color: "band-2" },
      { key: "75", label: "75–94%", value: 1800, valueLabel: "1,800", color: "band-3" },
      { key: "50", label: "50–74%", value: 0, valueLabel: "0", color: "band-4" },
      { key: "new", label: "New", value: 9200, valueLabel: "9,200", color: "band-new" },
    ],
  },
};

/** A long name takes at most half the width, and the bars stay in line. */
export const LongNames: Story = {
  args: {
    label: "Words by project",
    rows: [
      {
        key: "help",
        label: "Help centre articles for the spring release, all regions and all products",
        value: 1200300,
        valueLabel: "1,200,300",
      },
      { key: "app", label: "App", value: 640000, valueLabel: "640,000" },
    ],
  },
};
