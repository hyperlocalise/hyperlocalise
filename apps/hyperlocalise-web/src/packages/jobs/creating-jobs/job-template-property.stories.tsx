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
import { expect, fn, screen } from "storybook/test";

import { JobTemplateProperty } from "./job-template-property";

const mtpe = { id: "mtpe", name: "AI translation, post-edit and proofread" };

const meta = {
  title: "Packages/Jobs/Creating jobs/Job Template Property",
  component: JobTemplateProperty,
  tags: ["autodocs"],
  args: {
    templates: [mtpe, { id: "people", name: "Translate and proofread" }],
    isLoading: false,
    loadFailed: false,
    selectedTemplate: null,
    onSelectTemplate: fn(),
  },
} satisfies Meta<typeof JobTemplateProperty>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Job template/ }));
    await userEvent.click(await screen.findByRole("option", { name: /post-edit/ }));
    await expect(args.onSelectTemplate).toHaveBeenCalledWith("mtpe");
  },
};

export const Picked: Story = { args: { selectedTemplate: mtpe } };

export const NotLoaded: Story = { args: { templates: [], loadFailed: true } };
