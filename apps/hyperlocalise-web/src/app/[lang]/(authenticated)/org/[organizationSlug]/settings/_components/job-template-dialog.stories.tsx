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
import { expect, fn, screen, userEvent } from "storybook/test";

import { JobTemplateDialog } from "./job-template-dialog";
import { createJobTemplatePreset } from "./job-template-form";

const meta = {
  title: "App/Settings/Job template dialog",
  component: JobTemplateDialog,
  args: {
    open: true,
    mode: "create",
    initialValues: createJobTemplatePreset("mtpe"),
    assigneeOptions: { people: [], teams: [] },
    isSaving: false,
    conflict: false,
    onOpenChange: fn(),
    onSubmit: fn(),
  },
} satisfies Meta<typeof JobTemplateDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Create: Story = {};

/** AI translation, then two proofread steps by different people, told apart by their titles. */
export const TwoStepReview: Story = {
  name: "Two-step review",
  play: async () => {
    await userEvent.click(await screen.findByRole("button", { name: /^Two-step review/ }));
    await expect(screen.getByDisplayValue("First review")).toBeInTheDocument();
    await expect(screen.getByDisplayValue("Second review")).toBeInTheDocument();
  },
};
