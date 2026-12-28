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
import { expect, fn } from "storybook/test";

import { TaskAudienceField } from "./task-audience-field";

const meta = {
  title: "Packages/Jobs/Completing jobs/Task Audience Field",
  component: TaskAudienceField,
  tags: ["autodocs"],
  args: {
    audience: [{ name: "French team", roles: ["localization_manager"] }, { name: "Linh Tran" }],
  },
} satisfies Meta<typeof TaskAudienceField>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("French team (localization manager), Linh Tran"),
    ).toBeInTheDocument();
  },
};

export const Editable: Story = {
  args: { onChange: fn() },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Change" }));
    await expect(args.onChange).toHaveBeenCalled();
  },
};

export const OnePerson: Story = { args: { audience: null, onChange: fn() } };

export const ManyPeople: Story = {
  args: {
    audience: [
      {
        name: "Donaudampfschifffahrtsgesellschaft localization",
        roles: ["reviewer", "translator"],
      },
      { name: "Aleksandra Wiśniewska-Kowalczyk" },
      { name: "Bartholomew Fitzgerald-Montgomery" },
      { name: "東京翻訳チーム" },
    ],
    onChange: fn(),
  },
};
