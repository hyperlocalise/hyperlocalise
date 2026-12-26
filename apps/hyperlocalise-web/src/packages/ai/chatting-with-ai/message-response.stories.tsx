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

import { MessageResponse } from "./message-response";

// Without this the table also lists every HTML attribute.
const OWN_PROPS = ["children", "isAnimating"];

const meta = {
  title: "Packages/AI/Chatting with AI/Message Response",
  component: MessageResponse,
  tags: ["autodocs"],
  parameters: { controls: { include: OWN_PROPS }, docs: { controls: { include: OWN_PROPS } } },
  argTypes: { children: { control: "text" } },
} satisfies Meta<typeof MessageResponse>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Lists, bold text and inline code. */
export const Default: Story = {
  args: {
    children: `Two strings on the checkout page are out of date:

1. **Pay now** should be "Jetzt bezahlen"
2. **Your basket** should be "Ihr Warenkorb"

Run \`hl push\` when you are ready.`,
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Pay now")).toBeVisible();
  },
};

/** Code and tables scroll inside the message. */
export const CodeAndTable: Story = {
  args: {
    children: `\`\`\`json
{ "checkout.pay": "Jetzt bezahlen" }
\`\`\`

| Key | German |
| --- | --- |
| checkout.pay | Jetzt bezahlen |`,
  },
};

/** The reply is still arriving, so the last word can be cut off. */
export const Arriving: Story = {
  args: { isAnimating: true, children: "Two strings on the checkout page are out of da" },
};
