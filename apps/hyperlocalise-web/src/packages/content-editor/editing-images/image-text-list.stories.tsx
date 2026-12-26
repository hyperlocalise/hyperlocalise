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
import { Rows } from "@/components/ui/layout/rows";
import { expect, fn, userEvent } from "storybook/test";

import { sampleImageText, worstImageText } from "./image-samples.fixture";
import {
  ImageTextKeys,
  ImageTextList,
  ImageTextStateBadge,
  ImageTextSummary,
} from "./image-text-list";
import { imageTextState, type ImageTextState } from "./image-text-state";

const meta = {
  title: "Packages/Content editor/Editing images/Image Text List",
  component: ImageTextList,
  args: {
    id: "texts",
    regions: worstImageText.regions,
    sourceLocale: "en",
    targetLocale: "de",
    selectedId: null,
    canEdit: true,
    disabled: false,
    stateOf: (region) =>
      imageTextState(region, "de", region.id === "small") as ImageTextState | null,
    onSelect: fn(),
    onTextChange: fn(),
    onTranslationChange: fn(),
    onNext: fn(),
    onLeave: fn(),
  },
  render: function Render(args) {
    const [selectedId, setSelectedId] = useState(args.selectedId);
    return (
      <ImageTextList
        {...args}
        selectedId={selectedId}
        onSelect={(id) => {
          setSelectedId(id);
          args.onSelect(id);
        }}
      />
    );
  },
} satisfies Meta<typeof ImageTextList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every state a text can be in, with long and awkward texts. */
export const EveryState: Story = {};

export const ViewOnly: Story = { args: { canEdit: false } };

/** Before the image is localised there is nothing to compare with, so no text has a state. */
export const NoLocalisedImage: Story = {
  args: { regions: sampleImageText.regions, stateOf: () => null },
};

/** What stands above and below the list: how many texts need a person, and the keys. */
export const SummaryAndKeys: Story = {
  render: () => (
    <Rows spacing="2u">
      <ImageTextSummary states={["mismatch", "outdated", "outdated", "matches", null]} />
      <ImageTextKeys />
    </Rows>
  ),
};

/** The states by themselves, as the list of texts of a video uses them too. */
export const Badges: Story = {
  render: () => (
    <Rows spacing="1u">
      {(["outdated", "mismatch", "matches", "unchecked", "adapted"] as const).map((state) => (
        <ImageTextStateBadge key={state} state={state} />
      ))}
    </Rows>
  ),
};

/** Enter goes to the next text, and Shift with Enter writes a new line. */
export const Keys: Story = {
  tags: ["!autodocs"],
  args: { regions: sampleImageText.regions },
  play: async ({ canvas, args }) => {
    const field = canvas.getByRole("textbox", { name: "Exact replacement 1 (de)" });
    await userEvent.click(field);
    await expect(args.onSelect).toHaveBeenCalledWith("headline");
    await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
    await expect(args.onNext).not.toHaveBeenCalled();
    await userEvent.keyboard("{Enter}");
    await expect(args.onNext).toHaveBeenCalledWith("button");
    await userEvent.keyboard("{Escape}");
    await expect(args.onLeave).toHaveBeenCalledWith("headline");
  },
};
