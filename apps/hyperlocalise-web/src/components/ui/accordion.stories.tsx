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
import { Box } from "./layout/box";

// Without this the table also lists every HTML attribute.
const OWN_PROPS = ["variant", "multiple", "defaultValue", "value", "onValueChange", "disabled"];

const meta = {
  title: "UI/Accordion",
  component: Accordion,
  subcomponents: { AccordionItem, AccordionTrigger, AccordionContent },
  tags: ["autodocs"],
  parameters: { controls: { include: OWN_PROPS }, docs: { controls: { include: OWN_PROPS } } },
  args: { multiple: false, variant: "card" },
  argTypes: { value: { control: false }, defaultValue: { control: false } },
  decorators: [
    (Story) => (
      <Box maxWidth="form">
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof Accordion>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One part is open at a time, unless you set `multiple`. */
export const Default: Story = {
  render: (args) => (
    <Accordion {...args} defaultValue={["provider"]}>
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

/** `variant="page"` is for the questions on a marketing page. */
export const Page: Story = {
  render: () => (
    <Accordion variant="page" defaultValue={["languages"]}>
      <AccordionItem value="languages">
        <AccordionTrigger>Which languages can I translate into?</AccordionTrigger>
        <AccordionContent>
          Every language your project needs, with a reviewer for each one if you want.
        </AccordionContent>
      </AccordionItem>
      <AccordionItem value="files">
        <AccordionTrigger>Which files can I upload?</AccordionTrigger>
        <AccordionContent>JSON, XLIFF, PO, Android, iOS and more.</AccordionContent>
      </AccordionItem>
    </Accordion>
  ),
  play: async ({ canvas, userEvent }) => {
    const files = canvas.getByRole("button", { name: "Which files can I upload?" });
    await userEvent.click(files);
    await expect(files).toHaveAttribute("aria-expanded", "true");
  },
};
