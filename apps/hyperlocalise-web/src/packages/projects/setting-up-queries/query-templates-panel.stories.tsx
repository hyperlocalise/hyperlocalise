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
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { assignableMembersFixture } from "@/packages/queries/tracking-queries/listed-issues.fixture";

import { QueryTemplatesPanel } from "./query-templates-panel";

const meta = {
  title: "Packages/Projects/Setting up queries/Query templates",
  component: QueryTemplatesPanel,
  args: {
    config: { defaultTemplateKey: null, assigneeByTemplate: [] },
    isLoading: false,
    isError: false,
    members: assignableMembersFixture,
    areMembersLoading: false,
    onRetry: fn(),
    onSave: fn(async () => {}),
  },
} satisfies Meta<typeof QueryTemplatesPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("combobox", { name: "Default template" }));
    await userEvent.click(await screen.findByRole("option", { name: "QA failure" }));
    await expect(args.onSave).toHaveBeenCalledWith({
      defaultTemplateKey: "tpl_qa_failure",
      assigneeByTemplate: {},
    });
    await waitFor(() => expect(canvas.getByText("Saved")).toBeVisible());
  },
};

/** The select shows what is saved again, and Try again keeps the choice. */
export const SaveFailed: Story = {
  args: { onSave: fn(() => Promise.reject(new Error("Only project managers can change this."))) },
  play: async ({ canvas }) => {
    const select = canvas.getByRole("combobox", { name: "Default template" });
    await userEvent.click(select);
    await userEvent.click(await screen.findByRole("option", { name: "QA failure" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Only project managers");
    await expect(select).toHaveTextContent("No template");
    await expect(canvas.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  },
};

/** Someone who left is still saved for a template, until people choose somebody else. */
export const AssigneeLeft: Story = {
  args: {
    config: {
      defaultTemplateKey: "tpl_qa_failure",
      assigneeByTemplate: [
        { templateKey: "tpl_qa_failure", userId: "user_gone", assignable: false },
      ],
    },
  },
};

export const LoadFailed: Story = { args: { config: undefined, isError: true } };
