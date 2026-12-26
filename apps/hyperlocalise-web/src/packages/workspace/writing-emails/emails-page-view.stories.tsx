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
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { EmailsPageView } from "./emails-page-view";
import {
  emailRulesFixture,
  loadPreviewFixture,
  savedEmailsFixture,
} from "./writing-emails.fixture";

const meta = {
  title: "Packages/Workspace/Writing emails/Emails page",
  component: EmailsPageView,
  parameters: { layout: "padded" },
  args: {
    saved: savedEmailsFixture,
    isError: false,
    onRetry: fn(),
    rules: emailRulesFixture,
    testAddress: "maya@example.com",
    loadPreview: loadPreviewFixture,
    onSave: fn(async (draft, revision: number) => ({
      status: "saved" as const,
      saved: { ...draft, revision: revision + 1 },
    })),
    onSendTest: fn(async () => {}),
  },
} satisfies Meta<typeof EmailsPageView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const NothingWritten: Story = { args: { saved: [] } };

export const Loading: Story = { args: { saved: undefined } };

export const LoadFailed: Story = { args: { saved: undefined, isError: true } };

/** The row says so once an email is in the workspace's own words. */
export const OpensAnEmail: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Edit Task assigned" }));
    const sheet = within(await screen.findByRole("dialog", { name: "Task assigned" }));
    await waitFor(() =>
      expect(sheet.getByRole("textbox", { name: "Message" })).toHaveTextContent("two hours"),
    );
  },
};
