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

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "./accordion";

// Without this the table also lists every HTML attribute.
const OWN_PROPS = ["multiple", "defaultValue", "value", "onValueChange", "disabled"];

const meta = {
  title: "UI/Accordion",
  component: Accordion,
  subcomponents: { AccordionItem, AccordionTrigger, AccordionContent },
  tags: ["autodocs"],
  parameters: { controls: { include: OWN_PROPS }, docs: { controls: { include: OWN_PROPS } } },
  args: { multiple: false },
  argTypes: { value: { control: false }, defaultValue: { control: false } },
} satisfies Meta<typeof Accordion>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One part is open at a time, unless you set `multiple`. */
export const Default: Story = {
  render: (args) => (
    <Accordion {...args} className="max-w-xl" defaultValue={["provider"]}>
      <AccordionItem value="provider">
        <AccordionTrigger>Provider setup</AccordionTrigger>
        <AccordionContent>
          Connect Phrase, Lokalise, or GitHub before syncing strings.
        </AccordionContent>
      </AccordionItem>
      <AccordionItem value="review">
        <AccordionTrigger>Review workflow</AccordionTrigger>
        <AccordionContent>
          Invite reviewers to approve locale updates before release.
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  ),
  play: async ({ canvas, userEvent }) => {
    const review = canvas.getByRole("button", { name: "Review workflow" });
    await userEvent.click(review);
    await expect(review).toHaveAttribute("aria-expanded", "true");
  },
};
