"use client";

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

import { HereToo } from "./here-too";

const mia = { userId: "user_mia", name: "Mia Chen" };
const otto = { userId: "user_otto", name: "Otto Klein" };

const meta = {
  title: "UI/HereToo",
  component: HereToo,
  tags: ["autodocs"],
  args: { people: [mia] },
} satisfies Meta<typeof HereToo>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OnePerson: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Mia Chen is here too")).toBeVisible();
  },
};

export const TwoPeople: Story = { args: { people: [mia, otto] } };

/** Someone who is changing the text is named first. The others are in the tooltip. */
export const Writing: Story = {
  args: { people: [mia, { ...otto, editing: true }] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Otto Klein is writing here")).toBeVisible();
  },
};

export const Crowd: Story = {
  args: {
    people: [
      mia,
      otto,
      { userId: "user_noname", name: "" },
      { userId: "user_ana", name: "Ana Ruiz" },
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("4 people are here too")).toBeVisible();
  },
};
