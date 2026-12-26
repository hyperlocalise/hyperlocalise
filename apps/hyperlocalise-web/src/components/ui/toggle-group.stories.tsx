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
import { expect, userEvent } from "storybook/test";

import { Box } from "./layout/box";
import { ToggleGroup, ToggleGroupItem } from "./toggle-group";

const meta = {
  title: "UI/Toggle Group",
  component: ToggleGroup,
  tags: ["autodocs"],
  args: {
    "aria-label": "Languages",
    multiple: true,
    size: "default",
    font: "sans",
    variant: "joined",
    disabled: false,
  },
  argTypes: {
    size: { control: "inline-radio", options: ["xs", "compact", "sm", "default", "lg"] },
    variant: { control: "inline-radio", options: ["joined", "separate"] },
    font: { control: "inline-radio", options: ["sans", "mono"] },
    value: { control: false },
    defaultValue: { control: false },
    children: { control: false },
  },
} satisfies Meta<typeof ToggleGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Related options that can be on together. Name the group with `aria-label`. */
export const Default: Story = {
  render: (args) => (
    <ToggleGroup {...args} defaultValue={["fr", "de"]}>
      <ToggleGroupItem value="fr">French</ToggleGroupItem>
      <ToggleGroupItem value="de">German</ToggleGroupItem>
      <ToggleGroupItem value="ja">Japanese</ToggleGroupItem>
    </ToggleGroup>
  ),
  play: async ({ canvas }) => {
    const japanese = canvas.getByRole("button", { name: "Japanese" });
    await userEvent.click(japanese);
    await expect(japanese).toHaveAttribute("aria-pressed", "true");
    await expect(canvas.getByRole("button", { name: "French" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  },
};

/** One option at most, and a second press turns it off. If one is always chosen, use `SegmentedControl`. */
export const Single: Story = {
  render: () => (
    <ToggleGroup aria-label="Import as" size="sm" defaultValue={["approved"]}>
      <ToggleGroupItem value="approved">Approved</ToggleGroupItem>
      <ToggleGroupItem value="translated">Translated</ToggleGroupItem>
    </ToggleGroup>
  ),
  play: async ({ canvas }) => {
    const approved = canvas.getByRole("button", { name: "Approved" });
    const translated = canvas.getByRole("button", { name: "Translated" });
    await expect(approved).toHaveAttribute("aria-pressed", "true");

    await userEvent.click(translated);
    await expect(translated).toHaveAttribute("aria-pressed", "true");
    await expect(approved).toHaveAttribute("aria-pressed", "false");
  },
};

/** A list that can grow long, here of screen sizes. Each line starts with a whole button. */
export const Separate: Story = {
  render: () => (
    <Box maxWidth="step">
      <ToggleGroup
        aria-label="Screen size"
        size="compact"
        font="mono"
        variant="separate"
        defaultValue={["390x844"]}
      >
        {[
          "390x844",
          "430x932",
          "768x1024",
          "1024x768",
          "1280x800",
          "1440x900",
          "1536x864",
          "1920x1080",
          "2560x1440",
          "3840x2160",
        ].map((size) => (
          <ToggleGroupItem key={size} value={size}>
            {size}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </Box>
  ),
  play: async ({ canvas }) => {
    const first = canvas.getByRole("button", { name: "390x844" }).getBoundingClientRect();
    const last = canvas.getByRole("button", { name: "3840x2160" }).getBoundingClientRect();
    await expect(last.top).toBeGreaterThan(first.top);
  },
};

/** Can't be changed for now. What is on stays visible. */
export const Disabled: Story = {
  render: () => (
    <ToggleGroup aria-label="Languages" disabled defaultValue={["fr"]}>
      <ToggleGroupItem value="fr">French</ToggleGroupItem>
      <ToggleGroupItem value="de">German</ToggleGroupItem>
    </ToggleGroup>
  ),
};
