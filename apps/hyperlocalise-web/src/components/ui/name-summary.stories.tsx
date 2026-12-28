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

import { NameSummary } from "./name-summary";

const meta = {
  title: "UI/Name Summary",
  component: NameSummary,
  tags: ["autodocs"],
  args: { names: ["French", "German", "Japanese", "Korean"] },
  render: (args) => (
    <div className="max-w-48 text-sm">
      <NameSummary {...args} />
    </div>
  ),
} satisfies Meta<typeof NameSummary>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Short: Story = { args: { names: ["French", "German"] } };

/** The names are cut and the count stays. */
export const LongNames: Story = {
  args: {
    names: [
      "Benachrichtigungseinstellungen",
      "Datenschutz-Grundverordnung",
      ...Array.from({ length: 1282 }, (_, index) => `Project ${index}`),
    ],
  },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText("+1,282")).toBeVisible());
  },
};
