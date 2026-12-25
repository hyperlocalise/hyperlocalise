"use client";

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
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent } from "storybook/test";

import { ContentEditorVideoInspector } from "./video-inspector";
import { sampleVideoRefinements } from "./video-samples.fixture";
import { videoTextState } from "./video-text-state";

const meta = {
  title: "Packages/Content editor/Editing videos/Video Inspector",
  component: ContentEditorVideoInspector,
  args: {
    draft: sampleVideoRefinements,
    onChange: fn(),
    texts: {
      id: "texts",
      sourceLocale: "en",
      targetLocale: "de",
      selectedId: null,
      time: 0,
      stateOf: videoTextState,
      onSelect: fn(),
      onChange: fn(),
      onRemove: fn(),
      onRestore: fn(),
      onNext: fn(),
      onLeave: fn(),
    },
    onExtract: fn(),
    onAdd: fn(),
    canExtract: true,
    frameReady: true,
    extracting: false,
    canEdit: true,
    isBusy: false,
    tab: "text",
    onTabChange: fn(),
  },
  render: function Render(args) {
    const [tab, setTab] = useState(args.tab);
    return <ContentEditorVideoInspector {...args} tab={tab} onTabChange={setTab} />;
  },
} satisfies Meta<typeof ContentEditorVideoInspector>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OnScreenText: Story = {};

export const Sound: Story = { args: { tab: "sound" } };

export const NoText: Story = { args: { draft: { ...sampleVideoRefinements, elements: [] } } };

export const FindingText: Story = { args: { extracting: true } };

export const ViewOnly: Story = { args: { canEdit: false } };

export const Tabs: Story = {
  tags: ["!autodocs"],
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("tab", { name: "Sound" }));
    await expect(canvas.getByRole("tab", { name: "Sound" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  },
};
