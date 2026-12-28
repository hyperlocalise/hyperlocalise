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
import { expect } from "storybook/test";

import type { LottiePayload } from "@/lib/translation/lottie/lottie-document";

import { ContentEditorLottiePlayer } from "./lottie-player";
import { ContentEditorLottiePreview } from "./lottie-preview";

/** A coloured square that turns, which needs no font. */
const animation: LottiePayload = {
  v: "5.7.0",
  fr: 30,
  ip: 0,
  op: 60,
  w: 100,
  h: 100,
  layers: [
    {
      ty: 4,
      ip: 0,
      op: 60,
      st: 0,
      ks: {
        o: { a: 0, k: 100 },
        r: {
          a: 1,
          k: [
            { t: 0, s: [0], e: [90], i: { x: [0.5], y: [1] }, o: { x: [0.5], y: [0] } },
            { t: 60, s: [90] },
          ],
        },
        p: { a: 0, k: [50, 50, 0] },
        a: { a: 0, k: [0, 0, 0] },
        s: { a: 0, k: [100, 100, 100] },
      },
      shapes: [
        { ty: "rc", d: 1, s: { a: 0, k: [50, 50] }, p: { a: 0, k: [0, 0] }, r: { a: 0, k: 8 } },
        { ty: "fl", c: { a: 0, k: [0.4, 0.3, 0.9, 1] }, o: { a: 0, k: 100 } },
      ],
    },
  ],
};

const meta = {
  title: "Content Editor/Lottie preview",
  component: ContentEditorLottiePreview,
  decorators: [
    (Story) => (
      <div className="w-77 bg-background p-4 text-foreground">
        <Story />
      </div>
    ),
  ],
  args: {
    sourceAnimation: animation,
    targetAnimation: animation,
    sourceLocale: "en-US",
    targetLocale: "vi-VN",
  },
} satisfies Meta<typeof ContentEditorLottiePreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SourceAndTranslation: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { level: 3 })).toBeInTheDocument();
  },
};

export const Loading: Story = {
  args: { sourceAnimation: null, targetAnimation: null, isLoading: true },
};

export const NotAvailable: Story = {
  args: { sourceAnimation: null, targetAnimation: null },
};

export const OnePlayer: Story = {
  render: () => <ContentEditorLottiePlayer animationData={null} emptyLabel="Nothing to play" />,
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Nothing to play")).toBeInTheDocument();
  },
};
