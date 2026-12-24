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
import { CaretDownIcon } from "@phosphor-icons/react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";

import { Button } from "./button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "./collapsible";
import { Box } from "./layout/box";
import { Text } from "./typography";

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
    <Box maxWidth="form" border="standard" borderRadius="large" padding="2u">
      <Collapsible {...args}>
        <CollapsibleTrigger render={<Button variant="outline" />}>
          Project details
        </CollapsibleTrigger>
        <CollapsibleContent paddingTop="2u">
          <Text size="small" tone="subtle">
            Includes glossary sync, reviewer assignment, and repository write-back settings.
          </Text>
        </CollapsibleContent>
      </Collapsible>
    </Box>
  ),
  play: async ({ canvas, userEvent }) => {
    const trigger = canvas.getByRole("button", { name: "Project details" });
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(trigger);
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
  },
};

/** `variant="text"` is a quiet line inside other content. Its text lines up with what is around it. */
export const TextTrigger: Story = {
  render: () => (
    <Box maxWidth="form">
      <Text size="small">Translated 128 strings.</Text>
      <Collapsible>
        <CollapsibleTrigger variant="text">
          Show changes
          <CaretDownIcon className="size-3.5 transition-transform group-aria-expanded:rotate-180" />
        </CollapsibleTrigger>
        <CollapsibleContent paddingTop="1u" spacing="0.5u">
          <Text size="small">Added 12 strings in French.</Text>
          <Text size="small">Removed 3 strings in German.</Text>
        </CollapsibleContent>
      </Collapsible>
    </Box>
  ),
  play: async ({ canvas, userEvent }) => {
    const trigger = canvas.getByRole("button", { name: "Show changes" });
    const text = canvas.getByText("Translated 128 strings.");
    await expect(
      trigger.getBoundingClientRect().left + parseFloat(getComputedStyle(trigger).paddingLeft),
    ).toBe(text.getBoundingClientRect().left);
    await userEvent.click(trigger);
    await expect(canvas.getByText("Added 12 strings in French.")).toBeInTheDocument();
  },
};

/** `variant="panel"` fills the top of a frame, and `inset` lines the content up with it. */
export const PanelTrigger: Story = {
  render: () => (
    <Box maxWidth="form" border="standard" borderRadius="medium" overflow="hidden">
      <Collapsible defaultOpen>
        <CollapsibleTrigger variant="panel">
          <Text tagName="span" size="small" weight="medium" flexSize="grow">
            Work details
          </Text>
          <CaretDownIcon className="size-4 transition-transform group-aria-expanded:rotate-180" />
        </CollapsibleTrigger>
        <CollapsibleContent inset>
          <Text size="small">Language, job type and size.</Text>
        </CollapsibleContent>
      </Collapsible>
    </Box>
  ),
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("Language, job type and size.").getBoundingClientRect().left,
    ).toBe(canvas.getByText("Work details").getBoundingClientRect().left);
  },
};
