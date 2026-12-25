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
import { expect, fn, screen } from "storybook/test";

import { DomainBrand } from "./domain-brand";
import { storyCompetitors, storyEngineMentions } from "./researching-domains.fixture";

const meta = {
  title: "Packages/Domains/Researching domains/Domain brand",
  component: DomainBrand,
  tags: ["autodocs"],
  args: {
    engineMentions: storyEngineMentions,
    competitors: storyCompetitors,
    onAddCompetitors: fn(),
  },
} satisfies Meta<typeof DomainBrand>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Competitors are typed one on each line. */
export const AddingCompetitors: Story = {
  tags: ["!autodocs"],
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Add competitors" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(await screen.findByRole("textbox"), "Lokio");
    await userEvent.click(dialog.querySelector<HTMLButtonElement>('button[type="submit"]')!);
    await expect(args.onAddCompetitors).toHaveBeenCalledWith("Lokio");
  },
};

export const NoCompetitors: Story = { args: { competitors: [] } };
