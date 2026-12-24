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

import { Button } from "./button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "./collapsible";

// Without this the table also lists every HTML attribute.
const OWN_PROPS = ["defaultOpen", "open", "onOpenChange", "disabled"];

const meta = {
  title: "UI/Collapsible",
  component: Collapsible,
  subcomponents: { CollapsibleTrigger, CollapsibleContent },
  tags: ["autodocs"],
  parameters: { controls: { include: OWN_PROPS }, docs: { controls: { include: OWN_PROPS } } },
  args: { defaultOpen: true, disabled: false },
  argTypes: { defaultOpen: { control: false }, open: { control: false } },
} satisfies Meta<typeof Collapsible>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The button keeps its name, and says to screen readers whether the part is open. */
export const Default: Story = {
  render: (args) => (
    <Collapsible {...args} className="max-w-md rounded-2xl border p-4">
      <CollapsibleTrigger render={<Button variant="outline" />}>Project details</CollapsibleTrigger>
      <CollapsibleContent className="mt-4 text-sm text-muted-foreground">
        Includes glossary sync, reviewer assignment, and repository write-back settings.
      </CollapsibleContent>
    </Collapsible>
  ),
  play: async ({ canvas, userEvent }) => {
    const trigger = canvas.getByRole("button", { name: "Project details" });
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(trigger);
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
  },
};
