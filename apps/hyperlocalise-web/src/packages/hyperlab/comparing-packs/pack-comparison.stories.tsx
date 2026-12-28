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
import { expect, fn } from "storybook/test";

import type { HyperlabOtaDistribution } from "@/packages/hyperlab/running-experiments/experiment";
import {
  hyperlabCheckoutPack,
  hyperlabTrialPack,
} from "@/packages/hyperlab/showing-pages/hyperlab.fixture";
import {
  failedToLoad,
  loaded,
  stillLoading,
} from "@/packages/hyperlab/showing-pages/loaded.fixture";

import { HyperlabPackComparison } from "./pack-comparison";

const packOf = (pack: HyperlabOtaDistribution) => ({
  ...pack,
  distributionId: pack.id,
  revoked: false,
});

const meta = {
  title: "Packages/Hyperlab/Comparing packs/HyperlabPackComparison",
  component: HyperlabPackComparison,
  tags: ["autodocs"],
  args: {
    variants: [
      { key: "control", isControl: true, pack: packOf(hyperlabCheckoutPack) },
      { key: "new-headline", isControl: false, pack: packOf(hyperlabTrialPack) },
    ],
    otherKey: null,
    onOtherKeyChange: fn(),
    comparison: loaded({
      base: { sequence: 4 },
      other: { sequence: 1 },
      locales: [{ locale: "ja-JP", differences: 2 }],
      differences: [
        {
          locale: "ja-JP",
          file: "checkout.json",
          key: "checkout.title",
          base: "お支払い",
          other: "ご購入手続き",
        },
        {
          locale: "ja-JP",
          file: "checkout.json",
          key: "checkout.badge",
          base: null,
          other: "新着",
        },
      ],
      truncated: false,
    }),
  },
} satisfies Meta<typeof HyperlabPackComparison>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("ご購入手続き")).toBeInTheDocument();
    await expect(canvas.getByText("fr-FR", { exact: false })).toBeInTheDocument();
  },
};

export const NoDifferences: Story = {
  args: {
    comparison: loaded({
      base: { sequence: 4 },
      other: { sequence: 1 },
      locales: [],
      differences: [],
      truncated: false,
    }),
  },
};

export const Loading: Story = {
  args: { comparison: stillLoading() },
};

export const CouldNotLoad: Story = {
  args: { comparison: failedToLoad() },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toBeInTheDocument();
  },
};
