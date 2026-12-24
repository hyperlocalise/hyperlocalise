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
import { expect, fn, userEvent } from "storybook/test";

import { CopyButton, CopyField } from "./copy-button";
import { Box } from "./layout/box";
import { Rows } from "./layout/rows";

// Without this the table also lists every HTML attribute.
const OWN_PROPS = ["value", "label", "children", "onCopied", "variant", "size", "disabled"];

const meta = {
  title: "UI/Copy Button",
  component: CopyButton,
  subcomponents: { CopyField },
  tags: ["autodocs"],
  parameters: { controls: { include: OWN_PROPS }, docs: { controls: { include: OWN_PROPS } } },
  args: { value: "https://cdn.example.com/manifest.json", label: "Copy link" },
  argTypes: {
    value: { control: "text" },
    children: { control: "text" },
    variant: { control: "select", options: ["default", "secondary", "outline", "ghost", "quiet"] },
    size: { control: "select", options: ["icon-xs", "icon-sm", "icon", "xs", "sm", "default"] },
  },
  beforeEach: () => {
    // The browser that runs the stories may refuse clipboard access.
    const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: fn().mockResolvedValue(undefined) },
    });
    return () => {
      if (original) Object.defineProperty(navigator, "clipboard", original);
      else Reflect.deleteProperty(navigator, "clipboard");
    };
  },
} satisfies Meta<typeof CopyButton>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Only an icon beside the value. `label` names it and shows in a tooltip. */
export const Default: Story = {};

/** With text where nothing beside the button shows what is copied. */
export const WithText: Story = {
  args: { label: undefined, children: "Copy token" },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Copy token" }));
    await expect(await canvas.findByText("Copied")).toBeInTheDocument();
  },
};

/** `CopyField` shows the value too, for a URL, a hash or a new API key. */
export const Fields: Story = {
  render: () => (
    <Box maxWidth="form">
      <Rows spacing="2u">
        <CopyField label="Manifest URL" value="https://cdn.example.com/manifest.json" />
        <CopyField label="Hash" value={"9f86d081884c7d659a2feaa0c55ad015".repeat(3)} />
      </Rows>
    </Box>
  ),
};
