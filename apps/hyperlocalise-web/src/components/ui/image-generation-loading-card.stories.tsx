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
import { useEffect, useState } from "react";
import { expect } from "storybook/test";

import { ImageGenerationLoadingCard } from "./image-generation-loading-card";

const meta = {
  title: "UI/ImageGenerationLoadingCard",
  component: ImageGenerationLoadingCard,
  tags: ["autodocs"],
  args: { width: 1024, height: 768 },
  argTypes: {
    width: { control: "number" },
    height: { control: "number" },
    shape: { control: "inline-radio", options: ["block", "control"] },
    revealSrc: { control: false },
  },
  decorators: [
    (Story) => (
      <div className="max-w-md">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ImageGenerationLoadingCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Without `progress` it guesses, because most models do not say how far they are. */
export const Default: Story = {
  play: async ({ canvas }) => {
    const progress = canvas.getByRole("progressbar");
    await expect(progress).toHaveAccessibleName("Generating image");
    await expect(canvas.getByText("1024 × 768")).toBeInTheDocument();
  },
};

/** `progress` when the model reports it. */
export const RealProgress: Story = {
  args: { progress: 45 },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "45");
    await expect(canvas.getByText("45%")).toBeInTheDocument();
  },
};

/** The card takes the shape of the image, so nothing moves when it arrives. */
export const Portrait: Story = {
  args: { width: 768, height: 1024, progress: 75 },
};

/** Four by three while the size is not known. */
export const UnknownDimensions: Story = {
  args: { width: undefined, height: undefined },
};

/** `shape="control"` matches the smaller corners of images in a gallery. */
export const InGallery: Story = {
  args: { shape: "control", progress: 45 },
};

const REVEAL_SAMPLE_SRC = "/images/vimal-s-GBg3jyGS-Ug-unsplash.jpg";

/** Loads for a few seconds, then reveals a finished image; replays when the story remounts. */
export const Reveal: Story = {
  args: { width: 1280, height: 720 },
  render: function RevealStory(args) {
    const [revealSrc, setRevealSrc] = useState<string | null>(null);
    useEffect(() => {
      const timer = window.setTimeout(() => setRevealSrc(REVEAL_SAMPLE_SRC), 5_000);
      return () => window.clearTimeout(timer);
    }, []);
    return <ImageGenerationLoadingCard {...args} revealSrc={revealSrc} revealAlt="Sample" />;
  },
};
