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
import { expect, userEvent, waitFor } from "storybook/test";

import { Source, Sources, SourcesContent, SourcesTrigger } from "./sources";

// Without this the table also lists every HTML attribute.
const OWN_PROPS = ["defaultOpen", "children"];

const meta = {
  title: "Packages/AI/Chatting with AI/Sources",
  component: Sources,
  subcomponents: { SourcesTrigger, SourcesContent, Source },
  tags: ["autodocs"],
  parameters: { controls: { include: OWN_PROPS }, docs: { controls: { include: OWN_PROPS } } },
  argTypes: { children: { control: false } },
  render: (args) => (
    <Sources {...args}>
      <SourcesTrigger count={2} />
      <SourcesContent>
        <Source href="https://example.com/style-guide" title="German style guide" />
        <Source href="https://example.com/glossary" title="Checkout glossary" />
      </SourcesContent>
    </Sources>
  ),
} satisfies Meta<typeof Sources>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Closed at first, with the number of sources. Each one opens in a new tab. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button"));
    await waitFor(() =>
      expect(canvas.getByRole("link", { name: "German style guide" })).toBeVisible(),
    );
  },
};
