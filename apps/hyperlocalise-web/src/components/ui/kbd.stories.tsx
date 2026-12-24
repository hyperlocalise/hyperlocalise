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
import { expect, waitFor } from "storybook/test";

import { Button } from "./button";
import { Kbd, KbdGroup } from "./kbd";
import { Row } from "./layout/row";

const meta = {
  title: "UI/Kbd",
  component: Kbd,
  subcomponents: { KbdGroup },
  tags: ["autodocs"],
  args: { children: "Esc" },
  argTypes: { children: { control: "text" } },
} satisfies Meta<typeof Kbd>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One key. */
export const Default: Story = {};

/** `KbdGroup` holds keys that are pressed together, or one after another. */
export const Group: Story = {
  render: () => (
    <Row spacing="1.5u" alignY="center">
      <KbdGroup>
        <Kbd>Ctrl</Kbd>
        <Kbd>K</Kbd>
      </KbdGroup>
      <KbdGroup>
        <Kbd>G</Kbd>
        <Kbd>P</Kbd>
      </KbdGroup>
    </Row>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Ctrl").closest("kbd")).toHaveAttribute("data-slot", "kbd");
    await expect(canvas.getByText("K").closest("kbd")).toHaveAttribute("data-slot", "kbd");
  },
};

/** `tone="onPrimary"` keeps a key readable inside a primary button. */
export const InPrimaryButton: Story = {
  render: () => (
    <Row spacing="1.5u" alignY="center">
      <Button>
        Approve
        <KbdGroup aria-hidden>
          <Kbd tone="onPrimary">Ctrl</Kbd>
          <Kbd tone="onPrimary">Enter</Kbd>
        </KbdGroup>
      </Button>
      <Button variant="outline">
        Find context
        <KbdGroup aria-hidden>
          <Kbd>Ctrl</Kbd>
          <Kbd>J</Kbd>
        </KbdGroup>
      </Button>
    </Row>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Approve" })).toBeVisible();
  },
};

/** Keys keep their left-to-right order on a right-to-left page. */
export const RightToLeft: Story = {
  tags: ["!autodocs"],
  render: Group.render,
  globals: { direction: "rtl" },
  play: async ({ canvas }) => {
    await waitFor(() => expect(document.documentElement.dir).toBe("rtl"));
    const left = (key: string) => canvas.getByText(key).getBoundingClientRect().left;
    await expect(left("Ctrl")).toBeLessThan(left("K"));
  },
};
