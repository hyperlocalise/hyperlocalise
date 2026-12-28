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
import { expect, fn, screen, waitFor } from "storybook/test";

import { GuidelinePicker } from "./guideline-picker";

const meta = {
  title: "Packages/Guidelines/Assigning guidelines/Picker",
  component: GuidelinePicker,
  parameters: { layout: "padded" },
  args: {
    guidelines: [
      { id: "legal", title: "Legal checklist" },
      { id: "tone", title: "Tone for French" },
    ],
    loading: false,
    onAssign: fn(async () => undefined),
    onAssigned: fn(),
  },
} satisfies Meta<typeof GuidelinePicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("combobox"));
    await userEvent.click(await screen.findByRole("option", { name: "Tone for French" }));
    await userEvent.click(canvas.getByRole("button", { name: "Assign" }));
    await waitFor(() => expect(args.onAssigned).toHaveBeenCalledWith("tone"));
  },
};

export const Inline: Story = { args: { placement: "inline" } };

export const Loading: Story = { args: { loading: true } };
