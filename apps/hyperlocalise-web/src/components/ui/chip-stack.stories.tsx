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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, waitFor, within } from "storybook/test";

import { ChipStack } from "./chip-stack";
import { Column } from "./layout/column";
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";

const FILES = ["home.json", "pricing.json", "checkout.json", "emails.json", "legal.json"];
const chips = [...FILES, "help.json", "app.json"].map((name) => ({ id: name, content: name }));

const meta = {
  title: "UI/ChipStack",
  component: ChipStack,
  tags: ["autodocs"],
  args: { chips, renderCount: (hidden) => `+${hidden}` },
} satisfies Meta<typeof ChipStack>;

export default meta;
type Story = StoryObj<typeof meta>;

/** How many chips can be seen, and what the count says. */
function look(stack: Element) {
  const isShown = (element: Element) => element.getClientRects().length > 0;
  const parts = [...stack.children].filter(isShown);
  const count = parts.find((part) => part.textContent?.startsWith("+"));
  return { shown: parts.length - (count ? 1 : 0), count: count?.textContent };
}

/** The same chips in less and less room. The chips and the count always add up to all of them. */
export const Default: Story = {
  render: (args) => (
    <Rows spacing="1.5u">
      {(["18rem", "12rem", "8rem", "6rem"] as const).map((width) => (
        <Row key={width} spacing="0">
          <Column width={width}>
            <ChipStack {...args} />
          </Column>
        </Row>
      ))}
    </Rows>
  ),
  play: async ({ canvasElement }) => {
    const stacks = [...canvasElement.querySelectorAll("[data-slot=chip-stack]")];
    await waitFor(() => expect(stacks.map((stack) => look(stack).shown)).toEqual([5, 3, 1, 1]));
    for (const stack of stacks) {
      const { shown, count } = look(stack);
      await expect(shown + Number(count)).toBe(chips.length);
      await expect(stack.scrollWidth).toBeLessThanOrEqual(stack.clientWidth);
    }
  },
};

/** With all of them in sight there is no count. */
export const Few: Story = {
  args: { chips: chips.slice(0, 2) },
  render: (args) => (
    <Row spacing="0">
      <Column width="12rem">
        <ChipStack {...args} />
      </Column>
    </Row>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("pricing.json")).toBeVisible();
    await expect(
      look(canvasElement.querySelector("[data-slot=chip-stack]")!).count,
    ).toBeUndefined();
  },
};
